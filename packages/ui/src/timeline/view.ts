// The timeline viewport: docs/timeline/view.md.
//
// Strands from view.json, scrolling and zooming (strands locked together), clusters that expand
// on click, and a selected event highlighted in every strand. Cursors are drawn but can't be
// moved yet. Editing happens in the right panel: the Timeline editor (its span), the Calendars editor and the Event editor (the selected event,
// or a new one).
//
// Moments are SI seconds from t = 0 (docs/format/calendars/timeline.md). The
// timeline shows them in the display calendar view.json names for it, or on the counter when it
// names none; the choice is saved with view.setDisplay. The engine lays out in seconds
// (timeline.window); this side turns seconds into pixels. Layers are drawn relative to an anchor
// instant and moved with a transform while scrolling, so a scroll redraws nothing until new data
// arrives.
import type { CalendarTicks, CompiledCalendarData, Granularity, Tick, TimelineInfo, TimelineWindow, TimelineWindowArgs, Uuid, WindowItem } from "@lorebat/protocol";
import { counterTicks, dayOf, formatCounter, formatInstant, FUTURE, instantIn, JULIAN_YEAR, PAST, timeText, type CalendarView } from "@lorebat/engine/calendar";
import type { OpenProject } from "../project.js";
import type { EditorEntry, Viewport } from "../shell.js";
import { clear, h } from "../dom.js";
import { calendarIcon, eventIcon, timelineIcon, zoomInIcon, zoomOutIcon } from "../icons.js";
import { DateReadout } from "../date-readout.js";
import { LiveQuery } from "./live.js";
import { EventPanel } from "./event-panel.js";
import { CalendarPanel } from "./calendar-panel.js";
import { SpanPanel } from "./span-panel.js";
import { renderAxis, renderBands, renderGrid, renderStrand, type RenderContext } from "./render.js";
import { run } from "../commands.js";
import { addRange, clampTop, counterGranularityFor, fit, granularityFor, hourStepFor, MARKER_PX, pxToT, resolutionFor, zoomAt, zoomLimits, type View } from "./scale.js";
import type { Reckoning } from "./time-point-form.js";

export class TimelineViewport implements Viewport {
	readonly element: HTMLElement;
	readonly toolbar: Node[];
	readonly editors: EditorEntry[] = [
		{ id: "timeline", label: "Timeline", kind: "editor", icon: timelineIcon },
		{ id: "calendars", label: "Calendars", kind: "editor", icon: calendarIcon },
		{ id: "event", label: "Event", kind: "inspector", icon: eventIcon },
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
	/** What `ticks` were asked for. */
	private ticksArgs: { calendar: Uuid; granularity: Granularity } | null = null;
	private compiled: CompiledCalendarData | null = null;
	private compiling: string | null = null;

	private view: View = { top: 0, pps: 1 / 86_400 };
	private positioned = false;
	private calendarId: Uuid | null = null;
	private expanded: [number, number][][] = [];
	private selected: Uuid | null = null;
	private active = false;
	/** The anchor instant the layers were last drawn at. */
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
	private readonly dateBox = new DateReadout("tl-datebox");
	private readonly calendarSelect = h("select", { title: "Show moments in a calendar, or as time since t = 0" });

	constructor(private readonly project: OpenProject) {
		this.toolbar = [
			h("button", { type: "button", title: "Zoom out (−)", onclick: () => this.zoomBy(1 / 1.6) }, zoomOutIcon()),
			h("button", { type: "button", title: "Zoom in (+)", onclick: () => this.zoomBy(1.6) }, zoomInIcon()),
			h("button", { type: "button", title: "Show every event (Home)", onclick: () => this.fitAll() }, "Fit"),
			this.calendarSelect,
		];
		this.calendarSelect.addEventListener("change", () => {
			const id = this.calendarSelect.value === "" ? null : this.calendarSelect.value;
			this.calendarId = id;
			void this.loadCalendar();
			this.eventPanel.calendarChanged();
			this.refreshPanels();
			this.requestData(true);
			this.schedule(true);
			void run(this.project.client, "view.setDisplay", { view: "timeline", calendar: id });
		});
		const axisCol = h("div", { class: "tl-axis" }, this.axis);
		const gridCol = h("div", { class: "tl-gridcol" }, this.bands, this.grid);
		this.body.append(gridCol, axisCol, this.strandsBox, this.hover, this.dateBox.element);
		this.element = h("div", { class: "timeline" }, h("div", { class: "tl-main" }, this.heads, this.body));
		this.wireInput();
		new ResizeObserver(() => this.active && this.schedule(true)).observe(this.body);
		const client = project.client;
		this.eventPanel = new EventPanel({
			client,
			calendar: () => this.reckoning(),
			// The view can scroll past the span; new events can't start there.
			defaultInstant: () => Math.min(this.info?.span.max ?? Infinity, Math.max(this.info?.span.min ?? -Infinity, this.centerT())),
			select: (id) => this.selectEvent(id),
		});
		this.spanPanel = new SpanPanel({ client, info: () => this.info, calendar: () => this.reckoning() });
		this.calendarPanel = new CalendarPanel({
			client,
			calendars: () => this.info?.calendars.map((c) => ({ id: c.id, name: c.name })) ?? [],
			shown: () => this.calendarId,
			centerInstant: () => this.centerT(),
			reckoning: () => this.reckoning(),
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

	setViewMode(view: boolean): void {
		this.eventPanel.setViewMode(view);
	}

	// -----------------------------------------------------------------------
	// Viewport

	async show(route: string[]): Promise<void> {
		this.active = true;
		const [tText, event] = route;
		const routeKey = route.join("/");
		if (!this.infoLive) {
			this.infoLive = new LiveQuery(this.project.client, "timeline.info", (i) => this.infoChanged(i));
			this.infoLive.request({});
		}
		await this.whenInfo();
		const t = tText !== undefined && /^-?\d+$/.test(tText) ? Number(tText) : null;
		if (routeKey !== this.lastRoute && t !== null && Number.isSafeInteger(t)) {
			// A link to a moment: centre it, at a zoom where days can be told apart.
			const height = this.height();
			const pps = this.positioned ? Math.max(this.view.pps, height / (120 * 86_400)) : height / (60 * 86_400);
			this.setView({ pps, top: t - height / pps / 2 });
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

	async flush(): Promise<boolean> {
		return true;
	}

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
		const shown = this.calendarId;
		this.calendarId = i.display.timeline;
		if (shown !== this.calendarId) this.eventPanel.calendarChanged();
		clear(this.calendarSelect, [
			h("option", { value: "", selected: this.calendarId === null }, "Counter (SI)"),
			...i.calendars.map((c) => h("option", { value: c.id, selected: c.id === this.calendarId }, c.name)),
		]);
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

	/** What moments are shown and entered in: the calendar, null for the counter, undefined while the calendar loads. */
	private reckoning(): Reckoning | undefined {
		if (this.calendarId === null) return null;
		return this.calendarView() ?? undefined;
	}

	private height(): number {
		return Math.max(100, this.body.clientHeight || window.innerHeight - 120);
	}

	private limits(): [number, number] {
		const span = this.info?.span ?? { min: 0, max: JULIAN_YEAR };
		return zoomLimits(span.max - span.min + 1, this.height());
	}

	private setView(v: View): void {
		this.view = this.info ? clampTop(v, this.info.span, this.height()) : v;
	}

	/** What the engine should be asked for, given the view. */
	private wanted(): { window: TimelineWindowArgs; ticks: { calendar: Uuid; from: number; to: number; granularity: Granularity } | null } | null {
		const info = this.info;
		if (!info) return null;
		const screen = this.height() / this.view.pps;
		// One screen of overscan on each side, rounded so small scrolls reuse the same window.
		const step = Math.max(1, 2 ** Math.ceil(Math.log2(screen / 2)));
		let from = Math.floor((this.view.top - screen) / step) * step;
		let to = Math.ceil((this.view.top + 2 * screen) / step) * step;
		// Past the span, ask for the indeterminate events too.
		if (from <= info.span.min) from = PAST;
		if (to >= info.span.max) to = FUTURE;
		const window: TimelineWindowArgs = {
			from,
			to,
			globalFilter: info.globalFilter,
			strands: info.strands.map((s, i) => ({ filter: s.filter, expanded: this.expanded[i] ?? [] })),
			resolution: resolutionFor(this.view.pps),
		};
		const cal = info.calendars.find((c) => c.id === this.calendarId);
		const ticks = cal?.day ? { calendar: cal.id, from: Math.max(from, info.span.min - 1), to: Math.min(to, info.span.max + 1), granularity: granularityFor(this.view.pps, { ...cal, day: cal.day }) } : null;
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
		const screen = this.height() / this.view.pps;
		const covered = have !== null && have.from <= this.view.top - screen / 2 && have.to >= this.view.top + 1.5 * screen;
		if (force || !covered || have.resolution !== want.window.resolution) {
			if (!this.windowLive.wants(want.window)) this.windowLive.request(want.window);
		}
		if (want.ticks) {
			this.ticksLive ??= new LiveQuery(this.project.client, "calendar.ticks", (r) => {
				this.ticks = r;
				this.ticksArgs = this.ticksLive?.args as typeof this.ticksArgs;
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
		const screen = this.height() / this.view.pps;
		return {
			anchor: this.anchor,
			pps: this.view.pps,
			span: this.info!.span,
			from: Math.floor(this.view.top - screen),
			to: Math.ceil(this.view.top + 2 * screen),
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
		this.anchor = Math.floor(this.view.top);
		const ctx = this.context();
		const data = this.data;
		const calendar = this.calendarId !== null && this.ticksArgs?.calendar === this.calendarId ? this.ticks : null;
		const ticks = this.calendarId === null ? this.counterTicks(ctx.from, ctx.to) : this.withHours(calendar?.ticks ?? []);
		renderAxis(this.axis, ticks, ctx);
		renderGrid(this.grid, ticks, ctx);
		renderBands(this.bands, { before: calendar?.before ?? null, after: calendar?.after ?? null, calendarName: calendar?.calendarName ?? "", current: info.cursors.current }, ctx);
		const overflow: number[] = [];
		this.strandLayers.forEach((layer, i) => {
			const win = data?.strands[i];
			const width = layer.parentElement?.clientWidth ?? 200;
			overflow.push(win ? renderStrand(layer, win, ctx, width, { item: (it) => this.select(it), cluster: (c) => this.expand(i, c.lo, c.hi) }) : 0);
		});
		clear(
			this.heads,
			h("div", { class: "tl-head tl-head-axis" }, this.calendarId === null ? "t (SI)" : (calendar?.calendarName ?? "")),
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
		const shift = `translateY(${(this.anchor - this.view.top) * this.view.pps}px)`;
		for (const l of [this.axis, this.grid, this.bands, ...this.strandLayers]) l.style.transform = shift;
	}

	/** The counter's ticks between two instants, at the zoom. */
	private counterTicks(from: number, to: number): Tick[] {
		const span = this.info!.span;
		return counterTicks(Math.max(from, span.min), Math.min(to, span.max), counterGranularityFor(this.view.pps)) ?? [];
	}

	/** Day ticks with local-hour ticks between them, when days are far enough apart. */
	private withHours(ticks: Tick[]): Tick[] {
		const v = this.calendarView();
		const day = this.info?.calendars.find((c) => c.id === this.calendarId)?.day;
		const step = day ? hourStepFor(this.view.pps, day) : null;
		const g = this.ticksArgs?.granularity;
		if (!v || !step || g?.unit !== "day" || g.step !== 1) return ticks;
		const out: Tick[] = [];
		for (const k of ticks) {
			out.push(k);
			const d = dayOf(v.clock, k.t);
			for (let hour = step; hour < 24; hour += step) out.push({ t: instantIn(v.clock, d, hour / 24), label: timeText(hour / 24), major: false });
		}
		return out;
	}

	/** An instant as shown: in the display calendar (with the time once days are tall enough), or on the counter. */
	private format(t: number): string {
		const withTime = this.withTime();
		if (this.calendarId === null) return formatCounter(Math.round(t), withTime);
		const v = this.calendarView();
		if (!v) return t <= PAST ? "Past" : t >= FUTURE ? "Future" : formatCounter(Math.round(t), withTime);
		return formatInstant(v, Math.round(t), withTime).text;
	}

	/** Whether instants show their time: once the display calendar's days are tall enough. */
	private withTime(): boolean {
		const day = this.info?.calendars.find((c) => c.id === this.calendarId)?.day ?? 86_400;
		return day * this.view.pps >= 48;
	}

	private centerT(): number {
		return Math.round(pxToT(this.view, this.height() / 2));
	}

	private renderDateBox(): void {
		const t = this.centerT();
		const v = this.info && this.calendarId !== null ? this.calendarView() : null;
		if (v) this.dateBox.showInstant(v, t, this.withTime());
		else {
			this.dateBox.reset();
			this.dateBox.showText(this.info ? this.format(t) : "");
		}
	}

	private writeRoute(): void {
		clearTimeout(this.routeTimer);
		this.routeTimer = window.setTimeout(() => {
			if (!this.active) return;
			const route = `t/${this.centerT()}${this.selected ? `/${this.selected}` : ""}`;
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
		const seconds = hi - lo + 1;
		const height = this.height();
		if (seconds * this.view.pps < MARKER_PX * 4) {
			const pps = Math.min(this.limits()[1], Math.max(this.view.pps, (MARKER_PX * 4) / seconds));
			this.setView({ pps, top: (lo + hi + 1) / 2 - height / pps / 2 });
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
		const min = (MARKER_PX * 2) / this.view.pps;
		this.expanded = this.expanded.map((rs) => rs.filter(([a, b]) => b - a + 1 >= min));
	}

	private zoomBy(factor: number, anchorPx = this.height() / 2): void {
		const before = this.view.pps;
		this.setView(zoomAt(this.view, pxToT(this.view, anchorPx), factor, this.limits()));
		if (this.view.pps < before) this.pruneExpanded();
		this.schedule(true);
	}

	private scrollBy(px: number): void {
		this.setView({ pps: this.view.pps, top: this.view.top + px / this.view.pps });
		this.schedule();
	}

	private fitAll(): void {
		const info = this.info;
		if (!info) return;
		const height = this.height();
		if (info.extent) this.setView(fit(info.extent.min, info.extent.max, height, this.limits()));
		else this.setView(fit(info.cursors.current - 25 * JULIAN_YEAR, info.cursors.current + 25 * JULIAN_YEAR, height, this.limits()));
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
			drag = { y: e.clientY, top: this.view.top, moved: false };
			this.body.setPointerCapture(e.pointerId);
		});
		this.body.addEventListener("pointermove", (e) => {
			const rect = this.body.getBoundingClientRect();
			const py = e.clientY - rect.top;
			this.hover.hidden = false;
			this.hover.style.top = `${py}px`;
			this.hover.textContent = this.info ? this.format(pxToT(this.view, py)) : "";
			if (!drag) return;
			const dy = e.clientY - drag.y;
			if (Math.abs(dy) > 3) drag.moved = true;
			if (drag.moved) {
				this.setView({ pps: this.view.pps, top: drag.top - dy / this.view.pps });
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
