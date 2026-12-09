// The timeline viewport: docs/design/timeline-system.md#timeline-display.
//
// Strands from view.json, scrolling and zooming (strands locked together), clusters that expand
// on click, and a selected event highlighted in every strand. Cursors are drawn but can't be
// moved yet. Editing happens in the right panel: the Timeline editor (its span), the Calendars editor and the Event editor (the selected event,
// or a new one).
//
// The engine lays out in days (timeline.window); this side turns days into pixels. Layers are
// drawn relative to an anchor day and moved with a transform while scrolling, so a scroll
// redraws nothing until new data arrives.
import type { CalendarTicks, CompiledCalendarData, Granularity, TimelineInfo, TimelineWindow, TimelineWindowArgs, Uuid, WindowItem } from "@lorebat/protocol";
import { formatDay, FUTURE, PAST, type CalendarView } from "@lorebat/engine/calendar";
import type { OpenProject } from "../project.js";
import type { EditorEntry, Viewport } from "../shell.js";
import { clear, h } from "../dom.js";
import { LiveQuery } from "./live.js";
import { EventPanel } from "./event-panel.js";
import { CalendarPanel } from "./calendar-panel.js";
import { SpanPanel } from "./span-panel.js";
import { renderAxis, renderBands, renderGrid, renderStrand, type RenderContext } from "./render.js";
import { addRange, clampTop, fit, granularityFor, MARKER_PX, pxToDay, resolutionFor, zoomAt, zoomLimits, type View } from "./scale.js";

export class TimelineViewport implements Viewport {
	readonly element: HTMLElement;
	readonly toolbar: Node[];
	readonly editors: EditorEntry[] = [
		{ id: "timeline", label: "Timeline", kind: "editor" },
		{ id: "calendars", label: "Calendars", kind: "editor" },
		{ id: "event", label: "Event", kind: "editor" },
	];
	readonly panel = h("div", { class: "tl-panel" });
	openEditor: string | null = "event";
	onEditorChange: (() => void) | null = null;
	private readonly eventPanel: EventPanel;
	private readonly calendarPanel: CalendarPanel;
	private readonly spanPanel: SpanPanel;

	private info: TimelineInfo | null = null;
	private infoLive: LiveQuery<"timeline.info"> | null = null;
	private windowLive: LiveQuery<"timeline.window"> | null = null;
	private ticksLive: LiveQuery<"calendar.ticks"> | null = null;
	private data: TimelineWindow | null = null;
	private ticks: CalendarTicks | null = null;
	private compiled: CompiledCalendarData | null = null;
	private compiling: string | null = null;

	private view: View = { topDay: 0, ppd: 1 };
	private positioned = false;
	private calendarId: Uuid | null = null;
	private expanded: [number, number][][] = [];
	private selected: Uuid | null = null;
	private active = false;
	/** The anchor day the layers were last drawn at. */
	private anchor = 0;
	private frame = 0;
	private routeTimer = 0;
	private lastRoute = "";

	private readonly heads = h("div", { class: "tl-heads" });
	private readonly body = h("div", { class: "tl-body", tabindex: 0 });
	private readonly axis = h("div", { class: "tl-layer" });
	private readonly strandsBox = h("div", { class: "tl-strands" });
	private readonly grid = h("div", { class: "tl-layer" });
	private readonly bands = h("div", { class: "tl-layer" });
	private strandLayers: HTMLElement[] = [];
	private readonly hover = h("div", { class: "tl-hover", hidden: true });
	private readonly dateBox = h("div", { class: "tl-datebox" });
	private readonly calendarSelect = h("select", { title: "Calendar shown", hidden: true });

	constructor(private readonly project: OpenProject) {
		this.toolbar = [
			h("button", { type: "button", title: "Zoom out (−)", onclick: () => this.zoomBy(1 / 1.6) }, "−"),
			h("button", { type: "button", title: "Zoom in (+)", onclick: () => this.zoomBy(1.6) }, "+"),
			h("button", { type: "button", title: "Show every event (Home)", onclick: () => this.fitAll() }, "Fit"),
			this.calendarSelect,
		];
		this.calendarSelect.addEventListener("change", () => {
			this.calendarId = this.calendarSelect.value;
			void this.loadCalendar();
			this.requestData(true);
		});
		const axisCol = h("div", { class: "tl-axis" }, this.axis);
		const gridCol = h("div", { class: "tl-gridcol" }, this.bands, this.grid);
		this.body.append(gridCol, axisCol, this.strandsBox, this.hover, this.dateBox);
		this.element = h("div", { class: "timeline" }, h("div", { class: "tl-main" }, this.heads, this.body));
		this.wireInput();
		new ResizeObserver(() => this.active && this.schedule(true)).observe(this.body);
		const client = project.client;
		this.eventPanel = new EventPanel({
			client,
			calendar: () => this.calendarView(),
			defaultDay: () => this.centerDay(),
			select: (id) => this.selectEvent(id),
		});
		this.spanPanel = new SpanPanel({ client, info: () => this.info, calendar: () => this.calendarView() });
		this.calendarPanel = new CalendarPanel({
			client,
			calendars: () => this.info?.calendars.map((c) => ({ id: c.id, name: c.name })) ?? [],
			shown: () => this.calendarId,
			centerDay: () => this.centerDay(),
		});
	}

	// -----------------------------------------------------------------------
	// Editors

	open(editor: string | null): void {
		this.openEditor = editor;
		if (editor === "event") {
			this.panel.replaceChildren(this.eventPanel.element);
			if (this.active) void this.eventPanel.show(this.selected);
		} else if (editor === "timeline") {
			this.panel.replaceChildren(this.spanPanel.element);
			this.spanPanel.refresh();
		} else if (editor === "calendars") {
			this.panel.replaceChildren(this.calendarPanel.element);
			if (this.info) this.calendarPanel.refresh();
		} else {
			this.panel.replaceChildren();
		}
	}

	// -----------------------------------------------------------------------
	// Viewport

	async show(route: string[]): Promise<void> {
		this.active = true;
		const [dayText, event] = route;
		const routeKey = route.join("/");
		if (!this.infoLive) {
			this.infoLive = new LiveQuery(this.project.client, "timeline.info", (i) => this.infoChanged(i));
			this.infoLive.request({});
		}
		await this.whenInfo();
		const day = dayText !== undefined && /^-?\d+$/.test(dayText) ? Number(dayText) : null;
		if (routeKey !== this.lastRoute && day !== null) {
			// A link to a day: centre it, at a zoom where days can be told apart.
			const height = this.height();
			const ppd = this.positioned ? Math.max(this.view.ppd, height / 120) : height / 60;
			this.setView({ ppd, topDay: day + 0.5 - height / ppd / 2 });
			this.positioned = true;
			if (event) this.selected = event;
		} else if (!this.positioned) {
			this.fitAll();
			this.positioned = true;
		}
		this.lastRoute = routeKey;
		this.open(this.openEditor);
		this.schedule(true);
		this.body.focus({ preventScroll: true });
	}

	async leave(): Promise<void> {
		this.active = false;
		this.infoLive?.close();
		this.windowLive?.close();
		this.ticksLive?.close();
		this.infoLive = this.windowLive = this.ticksLive = null;
		this.info = null;
		this.eventPanel.close();
	}

	async flush(): Promise<void> {}

	// -----------------------------------------------------------------------
	// Data

	private infoWaiters: (() => void)[] = [];

	private whenInfo(): Promise<void> {
		if (this.info) return Promise.resolve();
		return new Promise((resolve) => this.infoWaiters.push(resolve));
	}

	private infoChanged(i: TimelineInfo): void {
		const strandsChanged = !this.info || JSON.stringify(this.info.strands.map((s) => s.filter)) !== JSON.stringify(i.strands.map((s) => s.filter)) || JSON.stringify(this.info.globalFilter) !== JSON.stringify(i.globalFilter);
		this.info = i;
		if (strandsChanged || this.expanded.length !== i.strands.length) this.expanded = i.strands.map(() => []);
		if (!this.calendarId || !i.calendars.some((c) => c.id === this.calendarId)) this.calendarId = i.calendars[0]?.id ?? null;
		clear(
			this.calendarSelect,
			i.calendars.map((c) => h("option", { value: c.id, selected: c.id === this.calendarId }, c.name)),
		);
		this.calendarSelect.hidden = i.calendars.length < 2;
		this.buildColumns();
		void this.loadCalendar();
		this.infoWaiters.splice(0).forEach((w) => w());
		this.refreshPanels();
		this.requestData(true);
	}

	/** Fetches the compiled calendar for formatting, once per key. */
	private async loadCalendar(): Promise<void> {
		const cal = this.info?.calendars.find((c) => c.id === this.calendarId);
		if (!cal || this.compiled?.key === cal.key || this.compiling === cal.key) return;
		this.compiling = cal.key;
		try {
			this.compiled = await this.project.client.query("calendar.compiled", { calendar: cal.id });
			this.eventPanel.calendarChanged();
			this.refreshPanels();
			this.renderDateBox();
		} finally {
			this.compiling = null;
		}
	}

	/** The open editor, when it draws from timeline.info or the shown calendar. */
	private refreshPanels(): void {
		if (this.openEditor === "calendars") this.calendarPanel.refresh();
		if (this.openEditor === "timeline") this.spanPanel.refresh();
	}

	private calendarView(): CalendarView | null {
		return this.compiled && this.compiled.calendar === this.calendarId ? this.compiled.view : null;
	}

	private height(): number {
		return Math.max(100, this.body.clientHeight || window.innerHeight - 120);
	}

	private limits(): [number, number] {
		const span = this.info?.span ?? { minDay: 0, maxDay: 365 };
		return zoomLimits(span.maxDay - span.minDay + 1, this.height());
	}

	private setView(v: View): void {
		this.view = this.info ? clampTop(v, this.info.span, this.height()) : v;
	}

	/** What the engine should be asked for, given the view. */
	private wanted(): { window: TimelineWindowArgs; ticks: { calendar: Uuid; from: number; to: number; granularity: Granularity } | null } | null {
		const info = this.info;
		if (!info) return null;
		const screen = this.height() / this.view.ppd;
		// One screen of overscan on each side, rounded so small scrolls reuse the same window.
		const step = Math.max(1, 2 ** Math.ceil(Math.log2(screen / 2)));
		let from = Math.floor((this.view.topDay - screen) / step) * step;
		let to = Math.ceil((this.view.topDay + 2 * screen) / step) * step;
		// Past the span, ask for the indeterminate events too.
		if (from <= info.span.minDay) from = PAST;
		if (to >= info.span.maxDay) to = FUTURE;
		const window: TimelineWindowArgs = {
			from,
			to,
			globalFilter: info.globalFilter,
			strands: info.strands.map((s, i) => ({ filter: s.filter, expanded: this.expanded[i] ?? [] })),
			resolution: resolutionFor(this.view.ppd),
		};
		const cal = info.calendars.find((c) => c.id === this.calendarId);
		const ticks = cal ? { calendar: cal.id, from: Math.max(from, info.span.minDay - 1), to: Math.min(to, info.span.maxDay + 1), granularity: granularityFor(this.view.ppd, cal) } : null;
		return { window, ticks };
	}

	/** Asks for new data when the view has left what was fetched, or `force`. */
	private requestData(force = false): void {
		const want = this.wanted();
		if (!want || !this.active) return;
		this.windowLive ??= new LiveQuery(this.project.client, "timeline.window", (r) => {
			this.data = r;
			this.schedule(true);
		});
		const have = this.windowLive.args as TimelineWindowArgs | null;
		const screen = this.height() / this.view.ppd;
		const covered = have !== null && have.from <= this.view.topDay - screen / 2 && have.to >= this.view.topDay + 1.5 * screen;
		if (force || !covered || have.resolution !== want.window.resolution) {
			if (!this.windowLive.wants(want.window)) this.windowLive.request(want.window);
		}
		if (want.ticks) {
			this.ticksLive ??= new LiveQuery(this.project.client, "calendar.ticks", (r) => {
				this.ticks = r;
				this.schedule(true);
			});
			const t = this.ticksLive.args as typeof want.ticks | null;
			const tCovered = t !== null && t.calendar === want.ticks.calendar && JSON.stringify(t.granularity) === JSON.stringify(want.ticks.granularity) && t.from <= want.ticks.from + screen && t.to >= want.ticks.to - screen;
			if (force || !tCovered) {
				if (!this.ticksLive.wants(want.ticks)) this.ticksLive.request(want.ticks);
			}
		}
	}

	// -----------------------------------------------------------------------
	// Drawing

	private dirty = false;

	/** Draws on the next frame: moves the layers, and redraws them when `redraw`. */
	private schedule(redraw = false): void {
		if (redraw) this.dirty = true;
		if (this.frame) return;
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			if (!this.active) return;
			if (this.dirty) this.redraw();
			this.dirty = false;
			this.place();
			this.requestData();
			this.renderDateBox();
			this.writeRoute();
		});
	}

	private context(): RenderContext {
		const screen = this.height() / this.view.ppd;
		return {
			anchor: this.anchor,
			ppd: this.view.ppd,
			span: this.info!.span,
			from: Math.floor(this.view.topDay - screen),
			to: Math.ceil(this.view.topDay + 2 * screen),
			selected: this.selected,
		};
	}

	private buildColumns(): void {
		const info = this.info!;
		if (this.strandLayers.length !== info.strands.length) {
			this.strandLayers = info.strands.map(() => h("div", { class: "tl-layer" }));
			this.strandsBox.replaceChildren(...this.strandLayers.map((l) => h("div", { class: "tl-strand" }, l)));
		}
		this.element.style.setProperty("--strands", String(info.strands.length));
	}

	private redraw(): void {
		const info = this.info;
		if (!info) return;
		this.anchor = Math.floor(this.view.topDay);
		const ctx = this.context();
		const data = this.data;
		const ticks = this.ticks?.ticks ?? [];
		renderAxis(this.axis, ticks, ctx);
		renderGrid(this.grid, ticks, ctx);
		renderBands(this.bands, { before: this.ticks?.before ?? null, after: this.ticks?.after ?? null, calendarName: this.ticks?.calendarName ?? "", current: info.cursors.current }, ctx);
		const overflow: number[] = [];
		this.strandLayers.forEach((layer, i) => {
			const win = data?.strands[i];
			const width = layer.parentElement?.clientWidth ?? 200;
			overflow.push(win ? renderStrand(layer, win, ctx, width, { item: (it) => this.select(it), cluster: (c) => this.expand(i, c.lo, c.hi) }) : 0);
		});
		clear(
			this.heads,
			h("div", { class: "tl-head tl-head-axis" }, this.ticks?.calendarName ?? ""),
			info.strands.map((s, i) => {
				const win = data?.strands[i];
				return h(
					"div",
					{ class: "tl-head" },
					h("div", { class: "tl-head-label", title: s.label }, s.label),
					h(
						"div",
						{ class: "tl-head-counts" },
						win ? `${win.shown} event${win.shown === 1 ? "" : "s"}` : "…",
						win && win.unknown > 0 && h("span", { class: "tl-unknown", title: "Events with an unknown start or end aren't on the timeline." }, ` · ${win.unknown} unknown`),
						(overflow[i] ?? 0) > 0 && h("span", { class: "tl-overflow", title: "Zoom in to see every column" }, ` · +${overflow[i]} columns`),
						(this.expanded[i]?.length ?? 0) > 0 && h("button", { type: "button", class: "link", title: "Group dense events again", onclick: () => this.collapse(i) }, "regroup"),
					),
				);
			}),
		);
	}

	/** Moves the layers to the current scroll position. */
	private place(): void {
		const shift = `translateY(${(this.anchor - this.view.topDay) * this.view.ppd}px)`;
		for (const l of [this.axis, this.grid, this.bands, ...this.strandLayers]) l.style.transform = shift;
	}

	private format(day: number): string {
		const v = this.calendarView();
		if (!v) return day <= PAST ? "Past" : day >= FUTURE ? "Future" : `day ${day}`;
		return formatDay(v, day).text;
	}

	private centerDay(): number {
		return Math.floor(pxToDay(this.view, this.height() / 2));
	}

	private renderDateBox(): void {
		this.dateBox.textContent = this.info ? this.format(this.centerDay()) : "";
	}

	private writeRoute(): void {
		clearTimeout(this.routeTimer);
		this.routeTimer = window.setTimeout(() => {
			if (!this.active) return;
			const route = `t/${this.centerDay()}${this.selected ? `/${this.selected}` : ""}`;
			this.lastRoute = route.slice(2);
			if (location.hash !== `#/${route}`) history.replaceState(null, "", `#/${route}`);
		}, 300);
	}

	// -----------------------------------------------------------------------
	// Actions

	private select(it: WindowItem | null): void {
		this.selectEvent(it?.event ?? null);
	}

	/** Selects an event (null: none) and shows it in the Event editor. */
	private selectEvent(id: Uuid | null): void {
		this.selected = id;
		if (id !== null && this.openEditor !== "event") {
			this.open("event");
			this.onEditorChange?.();
		} else if (this.openEditor === "event") void this.eventPanel.show(id);
		this.schedule(true);
	}

	private expand(strand: number, lo: number, hi: number): void {
		this.expanded[strand] = addRange(this.expanded[strand] ?? [], [lo, hi]);
		// Zoom in on the cluster if it is still too dense to read.
		const days = hi - lo + 1;
		const height = this.height();
		if (days * this.view.ppd < MARKER_PX * 4 && days * 24 < height * 4) {
			const ppd = Math.min(this.limits()[1], Math.max(this.view.ppd, (MARKER_PX * 4) / days));
			this.setView({ ppd, topDay: (lo + hi + 1) / 2 - height / ppd / 2 });
		}
		this.requestData(true);
		this.schedule(true);
	}

	private collapse(strand: number): void {
		this.expanded[strand] = [];
		this.requestData(true);
		this.schedule(true);
	}

	/** Drops expanded ranges too small to matter at this zoom. */
	private pruneExpanded(): void {
		const min = (MARKER_PX * 2) / this.view.ppd;
		this.expanded = this.expanded.map((rs) => rs.filter(([a, b]) => b - a + 1 >= min));
	}

	private zoomBy(factor: number, anchorPx = this.height() / 2): void {
		const before = this.view.ppd;
		this.setView(zoomAt(this.view, pxToDay(this.view, anchorPx), factor, this.limits()));
		if (this.view.ppd < before) this.pruneExpanded();
		this.schedule(true);
	}

	private scrollBy(px: number): void {
		this.setView({ ppd: this.view.ppd, topDay: this.view.topDay + px / this.view.ppd });
		this.schedule();
	}

	private fitAll(): void {
		const info = this.info;
		if (!info) return;
		const height = this.height();
		if (info.extent) this.setView(fit(info.extent.min, info.extent.max, height, this.limits()));
		else this.setView(fit(info.cursors.current - 365 * 25, info.cursors.current + 365 * 25, height, this.limits()));
		this.pruneExpanded();
		this.schedule(true);
	}

	// -----------------------------------------------------------------------
	// Input

	private wireInput(): void {
		this.body.addEventListener(
			"wheel",
			(e) => {
				e.preventDefault();
				const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.height() : 1;
				if (e.ctrlKey || e.metaKey) this.zoomBy(Math.exp(-e.deltaY * unit * 0.002), e.clientY - this.body.getBoundingClientRect().top);
				else this.scrollBy(e.deltaY * unit);
			},
			{ passive: false },
		);
		let drag: { y: number; top: number; moved: boolean } | null = null;
		this.body.addEventListener("pointerdown", (e) => {
			if (e.button !== 0 || (e.target as HTMLElement).closest(".tl-item, .tl-cluster")) return;
			drag = { y: e.clientY, top: this.view.topDay, moved: false };
			this.body.setPointerCapture(e.pointerId);
		});
		this.body.addEventListener("pointermove", (e) => {
			const rect = this.body.getBoundingClientRect();
			const py = e.clientY - rect.top;
			this.hover.hidden = false;
			this.hover.style.top = `${py}px`;
			this.hover.textContent = this.info ? this.format(Math.floor(pxToDay(this.view, py))) : "";
			if (!drag) return;
			const dy = e.clientY - drag.y;
			if (Math.abs(dy) > 3) drag.moved = true;
			if (drag.moved) {
				this.setView({ ppd: this.view.ppd, topDay: drag.top - dy / this.view.ppd });
				this.schedule();
			}
		});
		const end = (e: PointerEvent) => {
			if (drag && !drag.moved && e.type === "pointerup") this.select(null);
			drag = null;
		};
		this.body.addEventListener("pointerup", end);
		this.body.addEventListener("pointercancel", end);
		this.body.addEventListener("pointerleave", () => (this.hover.hidden = true));
		this.body.addEventListener("keydown", (e) => {
			const height = this.height();
			const keys: Record<string, () => void> = {
				ArrowUp: () => this.scrollBy(-40),
				ArrowDown: () => this.scrollBy(40),
				PageUp: () => this.scrollBy(-height * 0.9),
				PageDown: () => this.scrollBy(height * 0.9),
				"+": () => this.zoomBy(1.6),
				"=": () => this.zoomBy(1.6),
				"-": () => this.zoomBy(1 / 1.6),
				Home: () => this.fitAll(),
				Escape: () => this.select(null),
			};
			const k = keys[e.key];
			if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
			e.preventDefault();
			k();
		});
	}

}
