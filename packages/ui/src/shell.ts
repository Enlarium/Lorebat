// The app frame around the viewports (layout.png):
//
//   [icon] [project]  [< >]  [ search ]                    [View | Edit]
//   File | Wiki | Astronomy | Timeline
//   Editors, Viewers, Calculators | Display (the active viewport) | Open Editor/Viewer/Calculator
//   status bar: save state, history
//
// The left column lists the active viewport's editors, viewers and calculators, by kind. Its right
// edge is dragged to switch between icons with names and icons alone. The one chosen opens in the right column, which is hidden while none is open. Its left edge is
// dragged to share the width with the Display; its × closes it. Editors are only offered in Edit
// Mode: View Mode leaves them out and closes an open one, and hides the left column when nothing
// else is listed. Routes: `#/t…` is the timeline, `#/a…` the astronomy view, `#/f…` the family tree, anything else the wiki.
import type { Subscription } from "@lorebat/client";
import type { WikiInfo } from "@lorebat/protocol";
import type { SaveState } from "@lorebat/storage-fsa";
import type { OpenProject } from "./project.js";
import { clear, h } from "./dom.js";
import { downloadProject } from "./download.js";
import { reportError } from "./errors.js";
import { feedbackLinks } from "./feedback.js";
import { calculatorIcon, closeIcon, editorIcon, logoIcon, nextIcon, previousIcon, viewerIcon } from "./icons.js";
import { run } from "./commands.js";
import { WikiViewport } from "./wiki/app.js";
import { pageLink } from "./wiki/page.js";
import { TimelineViewport } from "./timeline/view.js";
import { AstronomyViewport } from "./astronomy/view.js";
import { FamilyTreeViewport } from "./family-tree/view.js";

/**
 * What an entry of the left column is. Editors only show in Edit Mode; an inspector shows in both
 * and offers editing only in Edit Mode.
 */
export type EntryKind = "inspector" | "editor" | "viewer" | "calculator";

/** An editor, viewer or calculator a viewport offers in the left column. */
export interface EditorEntry {
	id: string;
	label: string;
	kind: EntryKind;
	icon(): SVGSVGElement;
}

const KIND_HEADINGS: [EntryKind, string, () => SVGSVGElement][] = [
	["inspector", "Inspectors", viewerIcon],
	["editor", "Editors", editorIcon],
	["viewer", "Viewers", viewerIcon],
	["calculator", "Calculators", calculatorIcon],
];

function kindHeading(label: string, icon: () => SVGSVGElement): HTMLElement {
	return h("h2", { title: label }, icon(), h("span", { class: "sidebar-label" }, label));
}

export interface Viewport {
	/** The viewport's content, kept while another viewport is shown. */
	readonly element: HTMLElement;
	/** Controls shown above the display while the viewport is active. */
	readonly toolbar: Node[];
	/** Shows the viewport at a route: the hash's path segments after its own prefix. */
	show(route: string[]): Promise<void>;
	/** Called before another viewport is shown: close subscriptions, commit pending edits. */
	leave(): Promise<void>;
	/** Commits pending edits, as before undo or a save. False if one couldn't be. */
	flush(): Promise<boolean>;
	/** The editors, viewers and calculators listed in the left column while the viewport is active. */
	readonly editors: EditorEntry[];
	/** The right column's content. */
	readonly panel: HTMLElement;
	/** The open entry's id, or null when none is open. */
	readonly openEditor: string | null;
	/** Told the app's mode, for inspectors that offer editing only in Edit Mode. */
	setViewMode?(view: boolean): void;
	/** Opens an entry in the right column, or closes it. */
	open(editor: string | null): void;
	/** Set by the shell: called when the viewport opens or closes an editor by itself. */
	onEditorChange: (() => void) | null;
}

/** The parts of the Navigation API used for back and forward, where the browser has it. */
interface NavigationLike extends EventTarget {
	readonly canGoBack: boolean;
	readonly canGoForward: boolean;
}

const VIEW_MODE_KEY = "lorebat.viewMode";
const PANEL_WIDTH_KEY = "lorebat.editorWidth";
const SIDEBAR_COLLAPSED_KEY = "lorebat.sidebarCollapsed";
/** Dragged narrower than this, in pixels, the left column shows icons alone. */
const SIDEBAR_SNAP = 96;
/** The narrowest the Open Editor and the Display may be dragged, in pixels. */
const MIN_PANEL = 260;
const MIN_DISPLAY = 320;

export class App {
	private info!: Subscription<WikiInfo>;
	private wiki!: WikiViewport;
	private timeline!: TimelineViewport;
	private astronomy!: AstronomyViewport;
	private familyTree!: FamilyTreeViewport;
	private active: Viewport | null = null;
	private routing = Promise.resolve();
	private viewMode = localStorage.getItem(VIEW_MODE_KEY) === "1";
	private appEl: HTMLElement | null = null;
	/** The viewport and entry last shown in the right column. */
	private shownEntry: string | null = null;
	private readonly nav = (window as unknown as { navigation?: NavigationLike }).navigation ?? null;

	// Top bar
	private readonly title = h("a", { href: "#/", class: "project-name" });
	private readonly backBtn = h("button", { type: "button", title: "Back (Alt+←)", "aria-label": "Back", onclick: () => history.back() }, previousIcon());
	private readonly forwardBtn = h("button", { type: "button", title: "Forward (Alt+→)", "aria-label": "Forward", onclick: () => history.forward() }, nextIcon());
	private readonly searchBox = h("input", { type: "search", placeholder: "Search…", class: "search", "aria-label": "Search the project" });
	private readonly searchResults = h("ul", { class: "search-dropdown", hidden: true });
	private readonly viewBtn = h("button", { type: "button", onclick: () => this.setViewMode(true) }, "View");
	private readonly editBtn = h("button", { type: "button", onclick: () => this.setViewMode(false) }, "Edit");

	// Menu bar
	private readonly fileBtn = h("button", { type: "button", class: "menu-button", "aria-haspopup": "menu", "aria-expanded": "false", onclick: () => this.toggleFileMenu() }, "File");
	private readonly undoItem = this.menuItem("Undo", "Ctrl+Z", () => void this.history("history.undo"));
	private readonly redoItem = this.menuItem("Redo", "Ctrl+Shift+Z", () => void this.history("history.redo"));
	private readonly fileMenu = h(
		"div",
		{ class: "menu", role: "menu", hidden: true },
		this.menuItem("Save now", "Ctrl+S", () => void this.save()),
		h("hr"),
		this.undoItem,
		this.redoItem,
		h("hr"),
		this.menuItem("Close project", "", () => void this.close(false)),
	);
	private readonly wikiTab = h("a", { href: "#/", class: "tab" }, "Wiki");
	private readonly timelineTab = h("a", { href: "#/t", class: "tab" }, "Timeline");
	private readonly astronomyTab = h("a", { href: "#/a", class: "tab" }, "Astronomy");
	private readonly familyTab = h("a", { href: "#/f", class: "tab" }, "Family tree");

	// Workspace
	private readonly sidebarBody = h("div", { class: "editor-sidebar-body" });
	private readonly sidebarResizer = h("div", { class: "sidebar-resizer", role: "separator", "aria-orientation": "vertical", "aria-label": "Collapse or expand the sidebar", "aria-valuemin": "0", "aria-valuemax": "1", tabindex: 0 });
	private readonly sidebar = h("aside", { class: "editor-sidebar", "aria-label": "Editors" }, this.sidebarBody, this.sidebarResizer);
	private readonly displayBar = h("div", { class: "display-bar" });
	private readonly host = h("div", { class: "viewport" });
	private readonly panelBody = h("div", { class: "editor-panel-body" });
	private readonly panelResizer = h("div", { class: "panel-resizer", role: "separator", "aria-orientation": "vertical", "aria-label": "Resize the editor", tabindex: 0 });
	private readonly panelSlot = h(
		"aside",
		{ class: "editor-panel", "aria-label": "Open editor", hidden: true },
		this.panelResizer,
		h("button", { type: "button", class: "panel-close", title: "Close the editor", "aria-label": "Close the editor", onclick: () => this.closeEditor() }, closeIcon()),
		this.panelBody,
	);
	private readonly banner = h("div", { class: "banner", hidden: true });

	// Status bar
	private readonly saveIndicator = h("span", { class: "save saved" }, "Saved");
	private readonly historyStatus = h("span", { class: "status-history" });
	private readonly feedback = feedbackLinks();

	constructor(
		private readonly root: HTMLElement,
		private readonly project: OpenProject,
		private readonly onClose: (reload: boolean) => void,
	) {
		if (project.browser) this.fileMenu.prepend(this.menuItem("Download as zip", "", () => void this.download()), h("hr"));
		this.searchBox.addEventListener("input", () => void this.liveSearch());
		this.searchBox.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && this.searchBox.value.trim() !== "") {
				location.hash = `#/search/${encodeURIComponent(this.searchBox.value)}`;
				this.searchResults.hidden = true;
			}
			if (e.key === "Escape") {
				this.searchResults.hidden = true;
				this.searchBox.blur();
			}
		});
		this.searchBox.addEventListener("blur", () => setTimeout(() => (this.searchResults.hidden = true), 200));
		// Following a search result fills the search bar with its title.
		const followResult = (e: Event) => {
			const link = (e.target as Element | null)?.closest<HTMLElement>(".search-dropdown a[data-title], .search-results a[data-title]");
			if (!link) return;
			this.searchBox.value = link.dataset["title"] ?? "";
			this.searchResults.hidden = true;
		};
		this.searchResults.addEventListener("click", followResult);
		this.host.addEventListener("click", followResult);
		const saved = Number(localStorage.getItem(PANEL_WIDTH_KEY));
		if (saved > 0) this.panelSlot.style.width = `${saved}px`;
		this.wireResizer();
		this.setSidebarCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
		this.wireSidebarResizer();
	}

	async start(): Promise<void> {
		this.info = await this.project.client.subscribe("wiki.info", {});
		this.info.onChange((i) => this.updateInfo(i));
		this.wiki = new WikiViewport(this.project, () => this.info.current);
		this.timeline = new TimelineViewport(this.project);
		this.astronomy = new AstronomyViewport(this.project);
		this.familyTree = new FamilyTreeViewport(this.project);
		this.appEl = h(
			"div",
			{ class: "app" },
			h(
				"header",
				{ class: "topbar" },
				h("a", { href: "#/", class: "app-icon", title: "Lorebat", "aria-label": "Home" }, logoIcon()),
				this.title,
				h("div", { class: "history-nav" }, this.backBtn, this.forwardBtn),
				h("div", { class: "search-wrap" }, this.searchBox, this.searchResults),
				h("div", { class: "mode-switch", role: "group", "aria-label": "Mode" }, this.viewBtn, this.editBtn),
			),
			h(
				"nav",
				{ class: "menubar" },
				h("div", { class: "menu-wrap" }, this.fileBtn, this.fileMenu),
				this.wikiTab,
				this.astronomyTab,
				this.timelineTab,
				this.familyTab,
			),
			this.banner,
			h("div", { class: "workspace" }, this.sidebar, this.displayBar, h("main", { class: "display" }, this.host), this.panelSlot),
			h("footer", { class: "statusbar" }, this.saveIndicator, this.historyStatus, this.feedback.element),
		);
		clear(this.root, this.appEl);
		this.setViewMode(this.viewMode);
		this.updateInfo(this.info.current);
		window.addEventListener("hashchange", this.onHash);
		window.addEventListener("keydown", this.keys);
		document.addEventListener("pointerdown", this.outsideMenu);
		this.nav?.addEventListener("currententrychange", this.updateNav);
		await this.route();
	}

	/** Shown by the storage adapter's events. */
	setSaveState(state: SaveState, detail?: string): void {
		this.saveIndicator.className = `save ${state}`;
		this.saveIndicator.textContent = { saved: "Saved", saving: "Saving…", unsaved: "Unsaved", conflict: "Saving paused", error: "Not saved" }[state];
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
		this.closeFileMenu();
		// Reloading says it loses unsaved changes. Closing must not do so unasked.
		if (!reload) {
			const committed = (await this.active?.flush()) ?? true;
			const saved = await this.project.storage.save();
			if (!(committed && saved) && !window.confirm("Some changes couldn't be saved. Close anyway and lose them?")) return;
		}
		await this.active?.leave();
		this.active = null;
		window.removeEventListener("hashchange", this.onHash);
		window.removeEventListener("keydown", this.keys);
		document.removeEventListener("pointerdown", this.outsideMenu);
		this.nav?.removeEventListener("currententrychange", this.updateNav);
		this.info.close();
		await this.project.close();
		this.onClose(reload);
	}

	private updateInfo(i: WikiInfo): void {
		this.title.textContent = i.projectName;
		document.title = `${i.projectName} — Lorebat`;
		this.undoItem.disabled = !i.canUndo;
		this.redoItem.disabled = !i.canRedo;
		this.historyStatus.textContent = [i.canUndo && "Ctrl+Z to undo", i.canRedo && "Ctrl+Shift+Z to redo"].filter(Boolean).join(" · ");
		this.wiki?.infoChanged(i);
	}

	private updateNav = (): void => {
		this.backBtn.disabled = this.nav ? !this.nav.canGoBack : false;
		this.forwardBtn.disabled = this.nav ? !this.nav.canGoForward : false;
	};

	private onHash = (): void => void this.route();

	/** Routes one at a time, so a fast second hash change waits for the first. */
	private route(): Promise<void> {
		this.routing = this.routing.then(() => this.routeNow()).catch((e) => console.error(e));
		return this.routing;
	}

	private async routeNow(): Promise<void> {
		this.updateNav();
		const parts = decodeURIComponent(location.hash.replace(/^#\/?/, "")).split("/");
		const which = parts[0] === "t" ? "timeline" : parts[0] === "a" ? "astronomy" : parts[0] === "f" ? "family" : "wiki";
		if (parts[0] === "search") this.searchBox.value = parts.slice(1).join("/");
		const target: Viewport = which === "timeline" ? this.timeline : which === "astronomy" ? this.astronomy : which === "family" ? this.familyTree : this.wiki;
		if (this.active !== target) {
			await this.active?.leave();
			if (this.active) this.active.onEditorChange = null;
			this.active = target;
			this.host.replaceChildren(target.element);
			this.displayBar.replaceChildren(...target.toolbar);
			this.displayBar.hidden = target.toolbar.length === 0;
			this.host.className = `viewport viewport-${which}`;
			this.wikiTab.toggleAttribute("aria-current", which === "wiki");
			this.timelineTab.toggleAttribute("aria-current", which === "timeline");
			this.astronomyTab.toggleAttribute("aria-current", which === "astronomy");
			this.familyTab.toggleAttribute("aria-current", which === "family");
			target.onEditorChange = () => this.renderEditors();
			this.renderEditors();
		}
		this.updateFeedback();
		await target.show(which === "wiki" ? parts : parts.slice(1));
	}

	private setViewMode(on: boolean): void {
		this.viewMode = on;
		localStorage.setItem(VIEW_MODE_KEY, on ? "1" : "0");
		this.appEl?.classList.toggle("view-mode", on);
		this.viewBtn.setAttribute("aria-pressed", String(on));
		this.editBtn.setAttribute("aria-pressed", String(!on));
		this.viewBtn.title = "Hide the editors to read and browse";
		this.editBtn.title = "Show the editors";
		this.wiki?.setViewMode(on);
		this.timeline?.setViewMode(on);
		this.astronomy?.setViewMode(on);
		this.familyTree?.setViewMode(on);
		this.renderEditors();
		this.updateFeedback();
	}

	private updateFeedback(): void {
		const view = this.active === this.timeline ? "timeline" : this.active === this.astronomy ? "astronomy" : this.active === this.familyTree ? "familyTree" : "wiki";
		this.feedback.update(view, this.viewMode ? "View" : "Edit");
	}

	/** The entries the left column offers now: editors only in Edit Mode. */
	private visibleEntries(v: Viewport): EditorEntry[] {
		return v.editors.filter((e) => !this.viewMode || e.kind !== "editor");
	}

	/** Draws the left and right columns from the active viewport. */
	private renderEditors(): void {
		const v = this.active;
		if (!v) return;
		const entries = this.visibleEntries(v);
		// An editor left open when switching to View Mode closes.
		if (v.openEditor !== null && !entries.some((e) => e.id === v.openEditor) && v.editors.some((e) => e.id === v.openEditor)) v.open(null);
		this.sidebar.hidden = this.viewMode && entries.length === 0;
		this.appEl?.classList.toggle("no-sidebar", this.sidebar.hidden);
		clear(
			this.sidebarBody,
			entries.length === 0
				? [kindHeading("Editors", editorIcon), h("p", { class: "hint sidebar-label" }, "Nothing to edit here yet.")]
				: KIND_HEADINGS.map(([kind, heading, icon]) => {
						const group = entries.filter((e) => e.kind === kind);
						if (group.length === 0) return null;
						return h(
							"section",
							{ class: "entry-group" },
							kindHeading(heading, icon),
							h(
								"ul",
								null,
								group.map((e) =>
									h(
										"li",
										null,
										h(
											"button",
											{
												type: "button",
												class: "editor-entry",
												title: e.label,
												"aria-pressed": String(v.openEditor === e.id),
												onclick: () => {
													v.open(v.openEditor === e.id ? null : e.id);
													this.renderEditors();
												},
											},
											e.icon(),
											h("span", { class: "sidebar-label" }, e.label),
										),
									),
								),
							),
						);
					}),
		);
		this.panelSlot.hidden = v.openEditor === null;
		if (this.panelBody.firstChild !== v.panel) this.panelBody.replaceChildren(v.panel);
		// A newly opened entry starts at its top, not where the last one was scrolled to.
		const shown = v.openEditor === null ? null : `${v === this.wiki ? "w" : v === this.timeline ? "t" : "a"}/${v.openEditor}`;
		if (shown !== this.shownEntry) this.panelBody.scrollTop = 0;
		this.shownEntry = shown;
	}

	private closeEditor(): void {
		this.active?.open(null);
		this.renderEditors();
	}

	// -----------------------------------------------------------------------
	// Sharing the width between the Display and the Open Editor

	private setPanelWidth(px: number): void {
		const total = this.panelSlot.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
		const sidebar = this.sidebar.getBoundingClientRect().width;
		const max = Math.max(MIN_PANEL, total - sidebar - MIN_DISPLAY);
		const width = Math.round(Math.min(max, Math.max(MIN_PANEL, px)));
		this.panelSlot.style.width = `${width}px`;
		localStorage.setItem(PANEL_WIDTH_KEY, String(width));
	}

	private wireResizer(): void {
		const r = this.panelResizer;
		r.addEventListener("pointerdown", (e) => {
			e.preventDefault();
			r.setPointerCapture(e.pointerId);
			const startX = e.clientX;
			const startWidth = this.panelSlot.getBoundingClientRect().width;
			this.appEl?.classList.add("resizing");
			const move = (m: PointerEvent) => this.setPanelWidth(startWidth + startX - m.clientX);
			const up = () => {
				r.removeEventListener("pointermove", move);
				r.removeEventListener("pointerup", up);
				r.removeEventListener("pointercancel", up);
				this.appEl?.classList.remove("resizing");
			};
			r.addEventListener("pointermove", move);
			r.addEventListener("pointerup", up);
			r.addEventListener("pointercancel", up);
		});
		r.addEventListener("dblclick", () => {
			this.panelSlot.style.width = "";
			localStorage.removeItem(PANEL_WIDTH_KEY);
		});
		r.addEventListener("keydown", (e) => {
			const step = e.shiftKey ? 64 : 16;
			const width = this.panelSlot.getBoundingClientRect().width;
			if (e.key === "ArrowLeft") this.setPanelWidth(width + step);
			else if (e.key === "ArrowRight") this.setPanelWidth(width - step);
			else return;
			e.preventDefault();
		});
	}

	// -----------------------------------------------------------------------
	// Collapsing the left column to its icons

	private get sidebarCollapsed(): boolean {
		return this.sidebar.classList.contains("collapsed");
	}

	private setSidebarCollapsed(on: boolean): void {
		this.sidebar.classList.toggle("collapsed", on);
		this.sidebarResizer.setAttribute("aria-valuenow", on ? "0" : "1");
		this.sidebarResizer.setAttribute("aria-valuetext", on ? "Icons only" : "Icons and names");
		localStorage.setItem(SIDEBAR_COLLAPSED_KEY, on ? "1" : "0");
	}

	private wireSidebarResizer(): void {
		const r = this.sidebarResizer;
		r.addEventListener("pointerdown", (e) => {
			e.preventDefault();
			r.setPointerCapture(e.pointerId);
			this.appEl?.classList.add("resizing");
			const left = this.sidebar.getBoundingClientRect().left;
			const move = (m: PointerEvent) => this.setSidebarCollapsed(m.clientX - left < SIDEBAR_SNAP);
			const up = () => {
				r.removeEventListener("pointermove", move);
				r.removeEventListener("pointerup", up);
				r.removeEventListener("pointercancel", up);
				this.appEl?.classList.remove("resizing");
			};
			r.addEventListener("pointermove", move);
			r.addEventListener("pointerup", up);
			r.addEventListener("pointercancel", up);
		});
		r.addEventListener("dblclick", () => this.setSidebarCollapsed(!this.sidebarCollapsed));
		r.addEventListener("keydown", (e) => {
			if (e.key === "ArrowLeft") this.setSidebarCollapsed(true);
			else if (e.key === "ArrowRight") this.setSidebarCollapsed(false);
			else if (e.key === "Enter") this.setSidebarCollapsed(!this.sidebarCollapsed);
			else return;
			e.preventDefault();
		});
	}

	// -----------------------------------------------------------------------
	// Search: wiki pages for now, shown in the wiki at #/search/…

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

	// -----------------------------------------------------------------------
	// File menu

	private menuItem(label: string, shortcut: string, action: () => void): HTMLButtonElement {
		return h(
			"button",
			{
				type: "button",
				role: "menuitem",
				onclick: () => {
					this.closeFileMenu();
					action();
				},
			},
			h("span", null, label),
			shortcut && h("kbd", null, shortcut),
		);
	}

	private toggleFileMenu(): void {
		if (this.fileMenu.hidden) {
			this.fileMenu.hidden = false;
			this.fileBtn.setAttribute("aria-expanded", "true");
			this.fileMenu.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
		} else this.closeFileMenu();
	}

	private closeFileMenu(): void {
		this.fileMenu.hidden = true;
		this.fileBtn.setAttribute("aria-expanded", "false");
	}

	private outsideMenu = (e: PointerEvent): void => {
		if (!this.fileMenu.hidden && !(e.target as Element | null)?.closest(".menu-wrap")) this.closeFileMenu();
	};

	// -----------------------------------------------------------------------
	// Saving and history

	private async save(): Promise<void> {
		await this.active?.flush();
		await this.project.storage.flush();
	}

	private async download(): Promise<void> {
		this.closeFileMenu();
		// The zip is made from what is saved.
		const committed = (await this.active?.flush()) ?? true;
		const saved = await this.project.storage.save();
		if (!(committed && saved) && !window.confirm("Some changes couldn't be saved, so the zip won't have them. Download anyway?")) return;
		try {
			await downloadProject(this.project.dir, this.info.current.projectName);
		} catch (e) {
			reportError("The project couldn't be downloaded", e instanceof Error ? e.message : String(e));
		}
	}

	private async history(name: "history.undo" | "history.redo"): Promise<void> {
		await this.active?.flush();
		await run(this.project.client, name, {});
	}

	private keys = (e: KeyboardEvent): void => {
		if (e.key === "Escape" && !this.fileMenu.hidden) {
			this.closeFileMenu();
			this.fileBtn.focus();
			return;
		}
		const mod = e.ctrlKey || e.metaKey;
		if (!mod) return;
		const key = e.key.toLowerCase();
		if (key === "s") {
			e.preventDefault();
			void this.save();
			return;
		}
		if (key === "k") {
			e.preventDefault();
			this.searchBox.focus();
			this.searchBox.select();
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
