// The wiki viewport: header, sidebar and the page area (docs/wiki/pages.md).
// The shell (../shell.ts) owns the frame, search, history and saving.
import type { Subscription } from "@lorebat/client";
import type { Page, PageRef, PageType, WikiInfo } from "@lorebat/protocol";
import type { OpenProject } from "../project.js";
import type { Viewport } from "../shell.js";
import { clear, h } from "../dom.js";
import { renderMarkdown } from "./markdown.js";
import { PageView, pageLink } from "./page.js";
import { run } from "../commands.js";
import { ReferenceDate } from "./reference-date.js";

const TYPES: PageType[] = ["article", "person", "place", "event", "organization", "state", "language", "body"];

export class WikiViewport implements Viewport {
	readonly element: HTMLElement;
	readonly toolbar: Node[];
	// The wiki's own actions are still on its pages; it lists no editors yet.
	readonly editors = [];
	readonly panel = h("div");
	readonly openEditor = null;
	onEditorChange: (() => void) | null = null;
	private chrome: { header: Subscription<Page> | null; sidebar: Subscription<Page> | null } = { header: null, sidebar: null };
	private readonly pageView: PageView;
	private readonly date: ReferenceDate;
	private readonly main = h("main", { class: "content" });
	private readonly headerArea = h("div", { class: "wiki-header" });
	private readonly sidebarArea = h("div", { class: "wiki-sidebar" });
	private onPage = false;
	private active = false;
	/** The subscription behind a non-page view, closed when the route changes. */
	private viewSub: { close(): void } | null = null;

	constructor(
		private readonly project: OpenProject,
		private readonly info: () => WikiInfo,
	) {
		this.pageView = new PageView(project.client);
		this.date = new ReferenceDate(project.client);
		this.toolbar = [
			h("button", { type: "button", onclick: () => void this.newArticle() }, "New article"),
			h("a", { href: "#/all", class: "button" }, "All pages"),
			...this.date.nodes,
		];
		this.element = h("div", { class: "columns" }, h("div", { class: "side" }, this.sidebarArea), h("div", { class: "center" }, this.headerArea, this.main));
	}

	async show(route: string[]): Promise<void> {
		this.active = true;
		this.infoChanged(this.info());
		void this.date.open();
		const [kind, ...rest] = route;
		const arg = rest.join("/");
		if (kind === "p" && arg) return this.showPage(arg);
		if (kind === "all") return this.showList();
		if (kind === "search") return this.showSearch(arg);
		return this.showPage(this.info().home);
	}

	async leave(): Promise<void> {
		this.active = false;
		this.date.close();
		await this.leavePage();
		for (const role of ["header", "sidebar"] as const) {
			this.chrome[role]?.close();
			this.chrome[role] = null;
		}
	}

	flush(): Promise<boolean> {
		return this.pageView.flush();
	}

	open(): void {}

	setViewMode(view: boolean): void {
		this.pageView.setViewMode(view);
	}

	/** wiki.info changed: the header and sidebar may be other articles now. */
	infoChanged(i: WikiInfo): void {
		if (!this.active) return;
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
		if (!this.active || this.chrome[role]) {
			sub.close();
			return;
		}
		this.chrome[role] = sub;
		const draw = (p: Page) => {
			area.hidden = false;
			area.innerHTML = renderMarkdown(p.body ?? "", p.links, p.values);
			area.appendChild(h("a", { class: "edit-chrome", href: `#/p/${p.id}`, title: `Edit the ${role}` }, "edit"));
		};
		sub.onChange((p) => ("error" in (p as object) ? clear(area) : draw(p)));
		draw(sub.current);
	}

	private async showPage(id: string): Promise<void> {
		this.viewSub?.close();
		this.viewSub = null;
		if (!this.onPage) {
			clear(this.main, this.pageView.element);
			this.onPage = true;
		}
		await this.pageView.show(id);
		this.element.closest(".viewport")?.scrollTo(0, 0);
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

	private async newArticle(): Promise<void> {
		const title = window.prompt("Title of the new article:");
		if (!title?.trim()) return;
		const r = await run(this.project.client, "article.create", { title });
		if (r.status === "committed") location.hash = `#/p/${r.created[0]}`;
	}
}
