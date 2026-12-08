// The wiki viewport: header, sidebar, search and the page area (docs/design/wiki.md#pages).
import type { Subscription } from "@lorebat/client";
import type { Page, PageRef, PageType, WikiInfo } from "@lorebat/protocol";
import type { SaveState } from "@lorebat/storage-fsa";
import type { OpenProject } from "../project.js";
import { clear, h } from "../dom.js";
import { renderMarkdown } from "./markdown.js";
import { PageView, pageLink } from "./page.js";
import { run } from "./commands.js";

const TYPES: PageType[] = ["article", "person", "place", "event", "organization", "state", "language"];

export class WikiApp {
	private info!: Subscription<WikiInfo>;
	private chrome: { header: Subscription<Page> | null; sidebar: Subscription<Page> | null } = { header: null, sidebar: null };
	private readonly pageView: PageView;
	private readonly main = h("main", { class: "content" });
	private readonly headerArea = h("div", { class: "wiki-header" });
	private readonly sidebarArea = h("div", { class: "wiki-sidebar" });
	private readonly saveIndicator = h("span", { class: "save saved" }, "Saved");
	private readonly banner = h("div", { class: "banner", hidden: true });
	private readonly undoBtn = h("button", { type: "button", title: "Undo (Ctrl+Z)", onclick: () => void this.history("history.undo") }, "Undo");
	private readonly redoBtn = h("button", { type: "button", title: "Redo (Ctrl+Shift+Z)", onclick: () => void this.history("history.redo") }, "Redo");
	private readonly title = h("a", { href: "#/", class: "project-name" });
	private readonly searchBox = h("input", { type: "search", placeholder: "Search the wiki", class: "search" });
	private readonly searchResults = h("ul", { class: "search-dropdown", hidden: true });
	private onPage = false;
	/** The subscription behind a non-page view, closed when the route changes. */
	private viewSub: { close(): void } | null = null;

	constructor(
		private readonly root: HTMLElement,
		private readonly project: OpenProject,
		private readonly onClose: (reload: boolean) => void,
	) {
		this.pageView = new PageView(project.client);
	}

	async start(): Promise<void> {
		const c = this.project.client;
		this.info = await c.subscribe("wiki.info", {});
		this.info.onChange((i) => this.updateInfo(i));

		this.searchBox.addEventListener("input", () => void this.liveSearch());
		this.searchBox.addEventListener("keydown", (e) => {
			if (e.key === "Enter") {
				location.hash = `#/search/${encodeURIComponent(this.searchBox.value)}`;
				this.searchResults.hidden = true;
			}
			if (e.key === "Escape") this.searchResults.hidden = true;
		});
		this.searchBox.addEventListener("blur", () => setTimeout(() => (this.searchResults.hidden = true), 200));

		clear(
			this.root,
			h(
				"div",
				{ class: "wiki" },
				h(
					"nav",
					{ class: "topbar" },
					this.title,
					h("div", { class: "search-wrap" }, this.searchBox, this.searchResults),
					h("button", { type: "button", onclick: () => void this.newArticle() }, "New article"),
					h("a", { href: "#/all", class: "button" }, "All pages"),
					this.undoBtn,
					this.redoBtn,
					this.saveIndicator,
					h("button", { type: "button", onclick: () => void this.close(false) }, "Close"),
				),
				this.banner,
				h("div", { class: "columns" }, h("div", { class: "side" }, this.sidebarArea), h("div", { class: "center" }, this.headerArea, this.main)),
			),
		);
		this.updateInfo(this.info.current);

		window.addEventListener("hashchange", this.route);
		window.addEventListener("keydown", this.keys);
		await this.route();
	}

	/** Shown by the storage adapter's events. */
	setSaveState(state: SaveState, detail?: string): void {
		this.saveIndicator.className = `save ${state}`;
		this.saveIndicator.textContent = { saved: "Saved", saving: "Saving…", unsaved: "Unsaved", conflict: "Paused", error: "Not saved" }[state];
		this.saveIndicator.title = detail ?? "";
	}

	externalChange(): void {
		this.banner.hidden = false;
		clear(
			this.banner,
			"Files in this project changed outside Lorebat. Saving is paused. ",
			h("button", { type: "button", onclick: () => void this.close(true) }, "Reload (loses this session's unsaved changes and history)"),
			h(
				"button",
				{
					type: "button",
					onclick: async () => {
						this.banner.hidden = true;
						await this.project.storage.resolveConflict("overwrite");
					},
				},
				"Overwrite (keep this session's version of the files it changed)",
			),
		);
	}

	private async close(reload: boolean): Promise<void> {
		await this.pageView.leave();
		window.removeEventListener("hashchange", this.route);
		window.removeEventListener("keydown", this.keys);
		this.info.close();
		await this.project.close();
		this.onClose(reload);
	}

	private updateInfo(i: WikiInfo): void {
		this.title.textContent = i.projectName;
		document.title = `${i.projectName} — Lorebat`;
		this.undoBtn.disabled = !i.canUndo;
		this.redoBtn.disabled = !i.canRedo;
		void this.updateChrome("header", i.header);
		void this.updateChrome("sidebar", i.sidebar);
	}

	/** The header and sidebar articles, shown on every page. */
	private async updateChrome(role: "header" | "sidebar", id: string | null): Promise<void> {
		const area = role === "header" ? this.headerArea : this.sidebarArea;
		const current = this.chrome[role];
		if (current && current.current.article === id) return;
		current?.close();
		this.chrome[role] = null;
		if (id === null) {
			clear(area);
			area.hidden = role === "header";
			if (role === "sidebar") clear(area, h("p", { class: "hint" }, "Pick an article as the sidebar from its “Wiki role” menu."));
			return;
		}
		const sub = await this.project.client.subscribe("article.page", { id });
		this.chrome[role] = sub;
		const draw = (p: Page) => {
			area.hidden = false;
			area.innerHTML = renderMarkdown(p.body ?? "", p.links);
			area.appendChild(h("a", { class: "edit-chrome", href: `#/p/${p.id}`, title: `Edit the ${role}` }, "edit"));
		};
		sub.onChange((p) => ("error" in (p as object) ? clear(area) : draw(p)));
		draw(sub.current);
	}

	private route = async (): Promise<void> => {
		const hash = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
		const [kind, ...rest] = hash.split("/");
		const arg = rest.join("/");
		if (kind === "p" && arg) return this.showPage(arg);
		if (kind === "all") return this.showList();
		if (kind === "search") return this.showSearch(arg);
		return this.showPage(this.info.current.home);
	};

	private async showPage(id: string): Promise<void> {
		this.viewSub?.close();
		this.viewSub = null;
		if (!this.onPage) {
			clear(this.main, this.pageView.element);
			this.onPage = true;
		}
		await this.pageView.show(id);
		window.scrollTo(0, 0);
	}

	private async leavePage(): Promise<void> {
		this.viewSub?.close();
		this.viewSub = null;
		if (!this.onPage) return;
		await this.pageView.leave();
		this.onPage = false;
	}

	private async showList(): Promise<void> {
		await this.leavePage();
		const select = h("select", null, h("option", { value: "" }, "All types"), TYPES.map((t) => h("option", { value: t }, t)));
		const list = h("ul", { class: "page-list" });
		const draw = (refs: PageRef[]) => clear(list, refs.map((r) => h("li", null, pageLink(r))));
		const sub = await this.project.client.subscribe("article.list", { types: [] });
		this.viewSub = sub;
		sub.onChange(draw);
		select.addEventListener("change", () => void sub.update({ types: select.value ? [select.value as PageType] : [] }));
		clear(this.main, h("h1", null, "All pages"), h("p", { class: "hint" }, "Pages in italics have no article yet."), select, list);
		draw(sub.current);
	}

	private async showSearch(text: string): Promise<void> {
		await this.leavePage();
		this.searchBox.value = text;
		const hits = await this.project.client.query("search", { text, limit: 100 });
		clear(
			this.main,
			h("h1", null, `Search: ${text}`),
			hits.length === 0
				? h("p", { class: "empty" }, "Nothing found.")
				: h(
						"ul",
						{ class: "search-results" },
						hits.map((x) => h("li", null, pageLink(x.page), x.detail && h("div", { class: "detail" }, x.match === "alias" ? `alias: ${x.detail}` : x.detail))),
					),
		);
	}

	private async liveSearch(): Promise<void> {
		const text = this.searchBox.value;
		if (text.trim() === "") {
			this.searchResults.hidden = true;
			return;
		}
		const hits = await this.project.client.query("search", { text, limit: 8 });
		if (this.searchBox.value !== text) return;
		this.searchResults.hidden = false;
		clear(
			this.searchResults,
			hits.map((x) => h("li", null, pageLink(x.page))),
			h("li", { class: "more" }, h("a", { href: `#/search/${encodeURIComponent(text)}` }, `All results for “${text}”`)),
		);
	}

	private async newArticle(): Promise<void> {
		const title = window.prompt("Title of the new article:");
		if (!title?.trim()) return;
		const r = await run(this.project.client, "article.create", { title });
		if (r.status === "committed") location.hash = `#/p/${r.created[0]}`;
	}

	private async history(name: "history.undo" | "history.redo"): Promise<void> {
		await this.pageView.flush();
		await run(this.project.client, name, {});
	}

	private keys = (e: KeyboardEvent): void => {
		const mod = e.ctrlKey || e.metaKey;
		if (!mod) return;
		const key = e.key.toLowerCase();
		if (key === "s") {
			e.preventDefault();
			void this.pageView.flush().then(() => this.project.storage.flush());
			return;
		}
		// Inside the editor, Ctrl+Z is the editor's own undo; elsewhere it is project history.
		const t = e.target as HTMLElement | null;
		if (t?.closest(".cm-editor, input, textarea, select")) return;
		if (key === "z" && !e.shiftKey) {
			e.preventDefault();
			void this.history("history.undo");
		} else if ((key === "z" && e.shiftKey) || key === "y") {
			e.preventDefault();
			void this.history("history.redo");
		}
	};
}
