// One wiki page: docs/wiki/pages.md#page-anatomy.
import type { EngineClient, Subscription } from "@lorebat/client";
import type { Page, PageRef, PanelSection, SubjectType } from "@lorebat/protocol";
import { clear, h } from "../dom.js";
import { renderMarkdown } from "./markdown.js";
import { createEditor, type BodyEditor } from "./editor.js";
import { run } from "../commands.js";
import { pickPage } from "./picker.js";

const SUBJECT_TYPES: SubjectType[] = ["person", "place", "event", "organization", "state", "language", "body"];

export class PageView {
	readonly element = h("article", { class: "page" });
	private sub: Subscription<Page> | null = null;
	private editor: BodyEditor | null = null;
	private editorArticle: string | null = null;
	private viewMode = false;
	private stop: (() => void) | null = null;
	private readonly headSlot = h("header", { class: "page-head" });
	private readonly panelSlot = h("div", { class: "panel-slot" });
	private readonly bodySlot = h("div", { class: "body-slot" });
	private readonly backlinksSlot = h("section", { class: "backlinks" });

	constructor(private readonly client: EngineClient) {}

	async show(id: string): Promise<void> {
		await this.closeEditor();
		this.stop?.();
		this.sub?.close();
		this.sub = null;
		try {
			this.sub = await this.client.subscribe("article.page", { id });
		} catch (e) {
			clear(this.element, h("h1", null, "No such page"), h("p", null, e instanceof Error ? e.message : String(e)));
			return;
		}
		// A push can carry an error if the page's entity was deleted (an undo, say).
		this.stop = this.sub.onChange((p) => ("error" in (p as object) ? this.gone() : this.render(p)));
		this.render(this.sub.current);
	}

	/** View Mode closes an open editor and offers no way to open one. */
	setViewMode(view: boolean): void {
		if (view === this.viewMode) return;
		this.viewMode = view;
		const redraw = () => this.sub && this.render(this.sub.current);
		if (view) void this.closeEditor().then(redraw);
		else redraw();
	}

	/** Commits the editor and closes the page. */
	async leave(): Promise<void> {
		await this.closeEditor();
		this.stop?.();
		this.sub?.close();
		this.sub = null;
	}

	flush(): Promise<boolean> {
		return this.editor?.flush() ?? Promise.resolve(true);
	}

	private gone(): void {
		void this.closeEditor();
		clear(this.element, h("h1", null, "This page no longer exists"), h("p", null, h("a", { href: "#/" }, "Go home")));
	}

	private async closeEditor(): Promise<void> {
		const e = this.editor;
		this.editor = null;
		this.editorArticle = null;
		await e?.destroy();
	}

	private render(page: Page): void {
		const c = this.client;
		const actions: HTMLElement[] = [];
		const btn = (label: string, onClick: () => unknown, title?: string) => h("button", { type: "button", onclick: onClick, title }, label);

		if (page.article !== null) {
			const article = page.article;
			if (this.editorArticle === article) actions.push(btn("Done", () => void this.closeEditor().then(() => this.sub && this.render(this.sub.current))));
			else actions.push(btn("Edit", () => this.openEditor(page)));
			actions.push(
				btn("Rename", async () => {
					const title = window.prompt(page.subject ? "New name (renames the entity too):" : "New title:", page.title);
					if (title !== null) await run(c, "article.setTitle", { article, title });
				}),
				btn("Aliases", async () => {
					const text = window.prompt("Aliases, separated by semicolons:", page.aliases.join("; "));
					if (text !== null) await run(c, "article.setAliases", { article, aliases: text.split(";") });
				}),
			);
			if (page.subject === null) {
				actions.push(
					btn("Attach subject…", async () => {
						const target = await pickPage(c, { title: "Attach this article to…", types: SUBJECT_TYPES, withoutArticle: true });
						if (!target) return;
						const keepNames = window.confirm(`Add “${page.title}”${page.aliases.length ? " and its aliases" : ""} to ${target.title}'s aliases?`);
						await run(c, "article.setSubject", { article, subject: target.id, keepNames });
					}),
				);
			} else {
				actions.push(
					btn("Detach subject", async () => {
						if (window.confirm(`Make this a generic article titled “${page.title}”? ${page.title} keeps no article.`)) {
							await run(c, "article.setSubject", { article, subject: null });
						}
					}),
				);
			}
			const roles = h(
				"select",
				{
					title: "Wiki roles",
					onchange: async (e: Event) => {
						const sel = e.target as HTMLSelectElement;
						const v = sel.value;
						sel.value = "";
						if (v === "home") await run(c, "wiki.setHome", { article });
						if (v === "header") await run(c, "wiki.setHeader", { article: page.roles.header ? null : article });
						if (v === "sidebar") await run(c, "wiki.setSidebar", { article: page.roles.sidebar ? null : article });
					},
				},
				h("option", { value: "" }, "Wiki role…"),
				!page.roles.home && h("option", { value: "home" }, "Make home page"),
				h("option", { value: "header" }, page.roles.header ? "Stop using as header" : "Use as header"),
				h("option", { value: "sidebar" }, page.roles.sidebar ? "Stop using as sidebar" : "Use as sidebar"),
			);
			actions.push(roles);
			actions.push(
				btn("Delete", async () => {
					const warn = page.backlinks.length > 0 ? `\n\n${page.backlinks.length} page(s) link here; those links will show as missing.` : "";
					if (!window.confirm(`Delete the article “${page.title}”?${warn}`)) return;
					await this.closeEditor();
					const r = await run(c, "article.delete", { article });
					if (r.status === "committed" && page.subject === null) location.hash = "#/";
				}),
			);
		}

		const badges = [page.roles.home && "home", page.roles.header && "header", page.roles.sidebar && "sidebar"].filter(Boolean) as string[];

		let bodyArea: HTMLElement;
		if (this.editor && this.editorArticle === page.article) {
			this.editor.refresh(page.links, page.values);
			bodyArea = this.editor.element;
		} else if (page.body === null) {
			bodyArea = h(
				"div",
				{ class: "virtual" },
				h("p", null, `${page.title} has no article yet.`),
				!this.viewMode && h(
					"button",
					{
						type: "button",
						class: "primary",
						onclick: async () => {
							const r = await run(c, "article.create", { subject: page.id });
							if (r.status === "committed" && this.sub) this.openEditor({ ...this.sub.current, article: r.created[0]!, body: "" });
						},
					},
					"Create article",
				),
			);
		} else if (page.body === "") {
			bodyArea = h("p", { class: "empty" }, "This article is empty. ", !this.viewMode && h("a", { href: "javascript:void 0", onclick: () => this.openEditor(page) }, "Write it."));
		} else {
			bodyArea = h("div", { class: "body" });
			bodyArea.innerHTML = renderMarkdown(page.body, page.links, page.values);
		}

		// The page is redrawn on every push, including the one that follows each commit of the
		// editor's own text. Everything is rebuilt except the body slot while it holds the editor:
		// moving a focused element in the DOM would take focus away from it mid-typing.
		if (!this.element.contains(this.bodySlot)) clear(this.element, this.headSlot, h("div", { class: "page-main" }, this.panelSlot, this.bodySlot), this.backlinksSlot);
		clear(
			this.headSlot,
			h("div", { class: "page-type" }, page.type === "article" ? "Article" : page.type, ...badges.map((b) => h("span", { class: "badge" }, b))),
			actions.length > 0 && h("div", { class: "actions" }, actions),
			h("h1", null, page.title),
			page.aliases.length > 0 && h("div", { class: "aliases" }, "Also: ", page.aliases.join(" · ")),
		);
		clear(this.panelSlot, page.panel.length > 0 && renderPanel(page.panel));
		if (this.bodySlot.firstChild !== bodyArea || this.bodySlot.childNodes.length !== 1) clear(this.bodySlot, bodyArea);
		clear(
			this.backlinksSlot,
			h("h2", null, "What links here"),
			page.backlinks.length === 0 ? h("p", { class: "empty" }, "No pages link here.") : h("ul", null, page.backlinks.map((b) => h("li", null, pageLink(b)))),
		);
	}

	private openEditor(page: Page): void {
		if (page.article === null) return;
		void this.closeEditor().then(() => {
			// "Create article" can resolve after a switch to View Mode.
			if (this.viewMode) return;
			this.editor = createEditor(this.client, page.article!, page.title, page.body ?? "", page.links, page.values);
			this.editorArticle = page.article;
			this.render(this.sub?.current ?? page);
			this.editor.focus();
		});
	}
}

export function pageLink(ref: PageRef): HTMLElement {
	return h("a", { href: `#/p/${ref.id}`, class: ref.article === null ? "virtual-link" : "", "data-title": ref.title }, ref.title, h("span", { class: "type" }, ref.type));
}

function renderPanel(sections: PanelSection[]): HTMLElement {
	return h(
		"aside",
		{ class: "panel" },
		h("div", { class: "panel-note" }, "Dates are shown as time since t = 0, in SI units; a display calendar for the wiki is to come."),
		sections.map((s) =>
			h(
				"section",
				null,
				h("h3", null, s.heading),
				h(
					"dl",
					null,
					s.rows.map((r) => [
						h("dt", null, r.label),
						h(
							"dd",
							null,
							r.items.map((it) => [
								it.kind === "text" ? it.text : it.page !== null ? h("a", { href: `#/p/${it.page}` }, it.name) : h("span", { class: "elink other", title: it.type }, it.name),
								" ",
							]),
						),
					]),
				),
			),
		),
	);
}
