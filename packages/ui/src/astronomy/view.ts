// The astronomy viewport: docs/design/astronomy.md#display.
//
// One solar system at a time. The Display holds a 3D view of the whole system around the centred
// body at the shown instant, or a top-down orrery of its satellites, and the system's bodies as an indented
// list. Everything else opens in the right column:
// - editors (Edit Mode only): System (name, age) and Body (the selected body's fields);
// - viewers: System (the system at a glance) and Body (the selected body's whole sheet, given and
//   computed; it follows the Body editor's unsaved draft);
// - calculators: Distance, Sky position and Occultations.
// The shown instant (SI seconds from t = 0) is this viewport's own state, starting at the timeline's
// current cursor; it steps and plays from the toolbar. No world's day is built in: with a display
// calendar picked in the toolbar (view.setDisplay, saved in view.json) the steps are that
// calendar's hours, days, months and years and the instant is shown and entered as its date; with
// none, both are in SI seconds with metric prefixes (ks, Ms, Gs).
import type { AstronomyInfo, AstronomyPositions, BodyInfo, CompiledCalendarData, TimelineInfo, Uuid } from "@lorebat/protocol";
import { typeLabel, valueOf } from "@lorebat/engine/orbits";
import { formatSiCounter, parseCounter, type CalendarView } from "@lorebat/engine/calendar";
import { run } from "../commands.js";
import type { OpenProject } from "../project.js";
import type { EditorEntry, Viewport } from "../shell.js";
import { clear, h, svg } from "../dom.js";
import { bodyIcon, distanceIcon, occultationIcon, outIcon, pauseIcon, playIcon, skyPositionIcon, stepBackIcon, stepForwardIcon, systemIcon, warningIcon } from "../icons.js";
import { DateReadout } from "../date-readout.js";
import { TimePointInput } from "../timeline/time-point-input.js";
import { LiveQuery } from "../timeline/live.js";
import { BodyPanel, type BodyPreview } from "./body-panel.js";
import { BodyViewer } from "./body-view.js";
import { DistanceCalculator } from "./distance-calc.js";
import { createSystem, SystemPanel } from "./system-panel.js";
import { renderOrrery } from "./orrery.js";
import { showShort, showValue } from "./quantity.js";
import { SystemViewer } from "./system-view.js";
import type { SizeKind, SpaceView } from "./space.js";
import { OccultationCalculator, SkyCalculator } from "./sky-panel.js";

/** What opens in the right column. */
interface Panel {
	readonly element: HTMLElement;
	/** After the bodies, the system or the selection changed. */
	refresh(): void;
	/** After the shown instant changed, for those that follow it. */
	timeChanged?(): void;
	/** Shown and hidden, for those that keep a live query. */
	open?(): void;
	close?(): void;
}

/** A step of the shown instant: a key that keeps its meaning while the calendar loads or changes, a label and its length, s. */
interface Step {
	key: string;
	label: string;
	seconds: number;
}

/** Steps with no calendar shown: SI seconds with metric prefixes, which belong to no world. */
const SI_STEPS: Step[] = [
	["100 s", 100],
	["1 ks", 1e3],
	["10 ks", 1e4],
	["100 ks", 1e5],
	["1 Ms", 1e6],
	["10 Ms", 1e7],
	["100 Ms", 1e8],
	["1 Gs", 1e9],
].map(([label, seconds]) => ({ key: String(seconds), label: label as string, seconds: seconds as number }));

/**
 * Steps in a calendar's own units: its local hour (a 24th of its day), its day, and its mean month
 * and year over the compiled table. A calendar without months has no month step.
 */
export function calendarSteps(v: CalendarView): Step[] {
	const day = v.clock.dayNs / 1e9;
	const t = v.tables;
	const days = t.yearStart[t.years]! - t.yearStart[0]!;
	const year = t.years > 0 ? (days / t.years) * day : 0;
	const months = t.monthsBefore[t.years]! - t.monthsBefore[0]!;
	const month = months > 0 && v.names.months.length > 0 ? (days / months) * day : 0;
	const out: Step[] = [
		{ key: "hour", label: "1 hour", seconds: day / 24 },
		{ key: "day", label: "1 day", seconds: day },
		{ key: "10day", label: "10 days", seconds: 10 * day },
	];
	if (month > 0) out.push({ key: "month", label: "1 month", seconds: month });
	if (year > 0) out.push({ key: "year", label: "1 year", seconds: year }, { key: "10year", label: "10 years", seconds: 10 * year });
	return out;
}

export class AstronomyViewport implements Viewport {
	readonly element: HTMLElement;
	readonly toolbar: Node[];
	readonly editors: EditorEntry[] = [
		{ id: "system", label: "System", kind: "editor", icon: systemIcon },
		{ id: "body", label: "Body", kind: "editor", icon: bodyIcon },
		{ id: "system-view", label: "System", kind: "viewer", icon: systemIcon },
		{ id: "body-view", label: "Body", kind: "viewer", icon: bodyIcon },
		{ id: "distance", label: "Distance", kind: "calculator", icon: distanceIcon },
		{ id: "sky", label: "Sky position", kind: "calculator", icon: skyPositionIcon },
		{ id: "occultations", label: "Occultations", kind: "calculator", icon: occultationIcon },
	];
	readonly panel = h("div", { class: "as-panel" });
	openEditor: string | null = "body-view";
	onEditorChange: (() => void) | null = null;

	private timeline: TimelineInfo | null = null;
	private astro: AstronomyInfo | null = null;
	private positions: AstronomyPositions | null = null;
	private compiled: CompiledCalendarData | null = null;
	private infoLive: LiveQuery<"timeline.info"> | null = null;
	private astroLive: LiveQuery<"astronomy.info"> | null = null;
	private posLive: LiveQuery<"astronomy.positions"> | null = null;

	private system: Uuid | null = null;
	private selected: Uuid | null = null;
	/** The shown instant, s; fractional while playing. */
	private t: number | null = null;
	/** Seconds per step, from `stepKey` in the steps shown. */
	private step = 1e6;
	private stepKey = "1000000";
	/** What the step menu was built for. */
	private stepsFor = "";
	/** The display calendar, from view.json; null for the counter. */
	private calendarId: Uuid | null = null;
	private mode: "top" | "3d" = "3d";
	private sizes: SizeKind = "enlarged";
	private space: SpaceView | null = null;
	private spaceLoading: Promise<void> | null = null;
	private spaceError: string | null = null;
	private playing = false;
	private lastFrame = 0;
	private frame = 0;
	/** The Body editor's unsaved draft, solved, for the Body viewer. */
	private preview: { id: Uuid; value: BodyPreview } | null = null;

	private readonly systemSelect = h("select", { title: "System shown", hidden: true });
	private readonly tInput = h("input", { type: "text", class: "as-day", "aria-label": "Shown instant, time since t = 0", title: "Time since t = 0 in SI seconds: 5000 s, 12.5 ks, 3.2 Ms, 1.1 Gs" });
	private readonly stepSelect = h("select", { title: "Step" });
	private readonly displaySelect = h("select", { title: "Show the instant in a calendar, or as time since t = 0" });
	private readonly dateLabel = new DateReadout("as-date");
	/** The date in the display calendar: opens a date input to go to another. */
	private readonly datePop = h("div", { id: `as-goto-${Math.random().toString(36).slice(2)}`, class: "as-help as-goto", popover: "auto", role: "dialog", "aria-label": "Go to a date" });
	private readonly dateBtn = h("button", { type: "button", class: "as-date-btn", popovertarget: this.datePop.id, title: "Go to a date", hidden: true }, this.dateLabel.element);
	private readonly playBtn = h("button", { type: "button", title: "Play (Space)" }, playIcon());
	private readonly orrery = svg("svg", { class: "as-orrery", role: "img", "aria-label": "Orrery" });
	private readonly orreryBox = h("div", { class: "as-orrery-box" }, this.orrery);
	private readonly upBtn = h("button", { type: "button", class: "as-up", title: "Show the body this one orbits" }, outIcon(), " Out");
	private readonly spaceNote = h("div", { class: "as-space-note", hidden: true });
	private readonly modeSelect = h("select", { title: "View" }, h("option", { value: "3d" }, "3D"), h("option", { value: "top" }, "Top-down"));
	private readonly sizeSelect = h("select", { title: "Body sizes" }, h("option", { value: "enlarged" }, "Enlarged bodies"), h("option", { value: "true" }, "True sizes"));
	private readonly table = h("div", { class: "as-tree" });
	private readonly empty = h("div", { class: "as-empty", hidden: true });

	private readonly bodyPanel: BodyPanel;
	private readonly systemPanel: SystemPanel;
	private readonly panels: Record<string, Panel>;
	/** The panel open in the right column. */
	private current: Panel | null = null;

	constructor(private readonly project: OpenProject) {
		this.stepSelect.addEventListener("change", () => {
			this.stepKey = this.stepSelect.value;
			this.step = this.steps().find((s) => s.key === this.stepKey)?.seconds ?? this.step;
		});
		this.renderSteps();
		this.datePop.addEventListener("toggle", (e) => {
			if ((e as ToggleEvent).newState !== "open") return;
			const v = this.calendarView();
			const t = Math.round(this.t ?? 0);
			const input = new TimePointInput(v, { state: "exact", t }, t, (p) => p.state === "exact" && this.setT(p.t), { exactOnly: true });
			clear(this.datePop, h("h4", null, "Go to"), input.element);
			// Placed by the button when shown, as anchor positioning isn't everywhere yet.
			const r = this.dateBtn.getBoundingClientRect();
			this.datePop.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - this.datePop.offsetWidth - 8))}px`;
			this.datePop.style.top = `${Math.min(r.bottom + 4, window.innerHeight - this.datePop.offsetHeight - 8)}px`;
		});
		this.systemSelect.addEventListener("change", () => {
			this.system = this.systemSelect.value;
			this.selected = this.system;
			this.update();
		});
		this.tInput.addEventListener("change", () => {
			const t = parseCounter(this.tInput.value);
			if (t !== null) this.setT(t);
			else this.tInput.classList.add("invalid");
		});
		this.displaySelect.addEventListener("change", () => {
			const id = this.displaySelect.value === "" ? null : this.displaySelect.value;
			this.calendarId = id;
			void this.loadCalendar();
			this.renderSteps();
			this.renderDate();
			void run(this.project.client, "view.setDisplay", { view: "astronomy", calendar: id });
		});
		this.playBtn.addEventListener("click", () => this.togglePlay());
		this.upBtn.addEventListener("click", () => {
			const f = this.focusBody();
			if (f?.given.parent) this.select(f.given.parent);
		});
		this.modeSelect.addEventListener("change", () => this.setMode(this.modeSelect.value === "top" ? "top" : "3d"));
		this.sizeSelect.addEventListener("change", () => {
			this.sizes = this.sizeSelect.value === "true" ? "true" : "enlarged";
			this.draw();
		});
		this.toolbar = [
			this.systemSelect,
			h("button", { type: "button", title: "Step back", onclick: () => this.setT((this.t ?? 0) - this.step) }, stepBackIcon()),
			this.playBtn,
			h("button", { type: "button", title: "Step forward", onclick: () => this.setT((this.t ?? 0) + this.step) }, stepForwardIcon()),
			this.stepSelect,
			h("label", { class: "as-day-label" }, this.tInput),
			this.displaySelect,
			this.dateBtn,
			this.datePop,
			h("button", { type: "button", title: "Go to the timeline's current moment", onclick: () => this.timeline && this.setT(this.timeline.cursors.current) }, "Now"),
			this.modeSelect,
			this.sizeSelect,
		];
		this.element = h(
			"div",
			{ class: "astronomy" },
			this.empty,
			h("div", { class: "as-top" }, this.orreryBox),
			this.table,
		);
		this.orreryBox.append(this.upBtn, this.spaceNote);
		this.orrery.style.display = "none";
		new ResizeObserver(() => this.draw()).observe(this.orreryBox);
		this.element.addEventListener("keydown", (e) => {
			if (e.key === " " && !(e.target as Element).matches("input, select, textarea, button")) {
				e.preventDefault();
				this.togglePlay();
			}
		});

		const client = project.client;
		this.bodyPanel = new BodyPanel({
			client,
			astronomy: () => this.astro,
			selected: () => this.selected,
			select: (id) => this.select(id),
			t: () => this.t ?? 0,
			preview: (id, value) => {
				this.preview = id !== null && value !== null ? { id, value } : null;
				if (this.current === this.panels["body-view"]) this.current.refresh();
			},
		});
		this.systemPanel = new SystemPanel({
			client,
			astronomy: () => this.astro,
			system: () => this.system,
			select: (id) => {
				this.system = id;
				this.select(id);
			},
		});
		const skyHost = {
			client,
			astronomy: () => this.astro,
			system: () => this.system,
			t: () => this.t,
			setT: (t: number) => this.setT(t),
			calendar: () => this.calendarView(),
		};
		this.panels = {
			system: this.systemPanel,
			body: this.bodyPanel,
			"system-view": new SystemViewer({ astronomy: () => this.astro, system: () => this.system, select: (id) => this.select(id) }),
			"body-view": new BodyViewer({ astronomy: () => this.astro, selected: () => this.selected, preview: () => this.preview }),
			distance: new DistanceCalculator({ client, astronomy: () => this.astro, system: () => this.system, t: () => this.t }),
			sky: new SkyCalculator(skyHost),
			occultations: new OccultationCalculator(skyHost),
		};
	}

	// -----------------------------------------------------------------------
	// Viewport

	open(editor: string | null): void {
		this.openEditor = editor;
		const panel = (editor !== null ? this.panels[editor] : undefined) ?? null;
		if (panel !== this.current) this.current?.close?.();
		this.current = panel;
		this.panel.replaceChildren(...(panel ? [panel.element] : []));
		if (panel?.open) panel.open();
		else panel?.refresh();
	}

	async show(route: string[]): Promise<void> {
		const client = this.project.client;
		if (!this.infoLive) {
			this.infoLive = new LiveQuery(client, "timeline.info", (i) => this.timelineChanged(i));
			this.infoLive.request({});
			this.astroLive = new LiveQuery(client, "astronomy.info", (a) => this.astroChanged(a));
			this.astroLive.request({});
			this.posLive = new LiveQuery(client, "astronomy.positions", (p, args) => {
				if (!this.posLive?.wants(args) && this.playing) return;
				this.positions = p;
				this.draw();
			});
		}
		const mode = route[1] === "top" ? "top" : "3d";
		if (mode !== this.mode) this.setMode(mode);
		const id = route[0];
		if (id && this.astro) this.select(id);
		else if (id) this.selected = id;
		this.open(this.openEditor);
		this.draw();
	}

	async leave(): Promise<void> {
		this.stopPlay();
		for (const l of [this.infoLive, this.astroLive, this.posLive]) l?.close();
		this.infoLive = this.astroLive = this.posLive = null;
		this.positions = null;
		this.current?.close?.();
		this.current = null;
		this.disposeSpace();
	}

	async flush(): Promise<void> {}

	// -----------------------------------------------------------------------
	// Data

	private timelineChanged(i: TimelineInfo): void {
		this.timeline = i;
		this.calendarId = i.display.astronomy;
		clear(this.displaySelect, [
			h("option", { value: "", selected: this.calendarId === null }, "Counter (SI)"),
			...i.calendars.map((c) => h("option", { value: c.id, selected: c.id === this.calendarId }, c.name)),
		]);
		if (this.t === null) this.setT(i.cursors.current);
		void this.loadCalendar();
		this.renderSteps();
		this.renderDate();
	}

	private astroChanged(a: AstronomyInfo): void {
		this.astro = a;
		const has = (id: Uuid | null) => id !== null && a.bodies.some((b) => b.uuid === id);
		if (!has(this.system) || !a.systems.includes(this.system!)) {
			const fromSelection = a.bodies.find((b) => b.uuid === this.selected)?.system ?? null;
			this.system = fromSelection ?? a.systems[0] ?? null;
		}
		if (!has(this.selected)) this.selected = this.system;
		this.update();
	}

	private async loadCalendar(): Promise<void> {
		const cal = this.timeline?.calendars.find((c) => c.id === this.calendarId);
		if (!cal || this.compiled?.key === cal.key) return;
		const compiled = await this.project.client.query("calendar.compiled", { calendar: cal.id });
		if (compiled.calendar !== this.calendarId) return;
		this.compiled = compiled;
		this.renderSteps();
		this.renderDate();
		this.current?.timeChanged?.();
	}

	/** The display calendar, once compiled; null for the counter or while it loads. */
	private calendarView(): CalendarView | null {
		return this.compiled && this.compiled.calendar === this.calendarId ? this.compiled.view : null;
	}

	/** Everything that follows from the bodies or the selection. */
	private update(): void {
		const a = this.astro;
		if (!a) return;
		this.systemSelect.hidden = a.systems.length < 2;
		clear(
			this.systemSelect,
			a.systems.map((id) => h("option", { value: id, selected: id === this.system }, a.bodies.find((b) => b.uuid === id)?.given.name ?? id)),
		);
		this.empty.hidden = this.system !== null;
		if (this.system === null) {
			clear(
				this.empty,
				h("h2", null, "No solar system yet"),
				h("p", null, "Design the sky of this world: a system, the stars at its centre, the planets that orbit them and their moons. Years, months and days follow from them."),
				h("button", { type: "button", class: "primary", onclick: () => void createSystem(this.project.client, (id) => this.select(id)) }, "Create a system"),
			);
		}
		this.renderTable();
		this.requestPositions();
		this.writeRoute();
		this.current?.refresh();
	}

	private select(id: Uuid | null): void {
		this.selected = id;
		const b = this.astro?.bodies.find((x) => x.uuid === id);
		if (b?.system && b.system !== this.system) this.system = b.system;
		this.update();
		this.draw();
	}

	/**
	 * The body both views centre on: the selection, or the parent of a selected belt or ring (it
	 * sits at its parent's centre and has no orbit of its own), else the system. A body whose orbit
	 * can't be placed has no position, so the system is shown instead.
	 */
	private focusBody(): BodyInfo | null {
		const a = this.astro;
		if (!a) return null;
		const system = a.bodies.find((b) => b.uuid === this.system) ?? null;
		let f = a.bodies.find((b) => b.uuid === this.selected && b.system === this.system) ?? null;
		if (f?.given.class === "belt" && f.given.parent) f = a.bodies.find((b) => b.uuid === f!.given.parent) ?? null;
		if (f && this.positions && !this.positions.bodies.some((b) => b.uuid === f.uuid)) return system;
		return f ?? system;
	}

	// -----------------------------------------------------------------------
	// Time

	private setT(t: number): void {
		const span = this.timeline?.span;
		this.t = span ? Math.min(span.max, Math.max(span.min, t)) : t;
		this.tInput.classList.remove("invalid");
		this.renderDate();
		this.requestPositions();
		this.current?.timeChanged?.();
	}

	/** The steps offered: the display calendar's units, or SI seconds without one. */
	private steps(): Step[] {
		const v = this.calendarView();
		return v ? calendarSteps(v) : SI_STEPS;
	}

	/**
	 * Rebuilds the step menu when the display calendar changes. The step keeps its key when the new
	 * menu has it, and otherwise becomes the one nearest in length.
	 */
	private renderSteps(): void {
		const v = this.calendarView();
		const key = v && this.compiled ? `${this.compiled.calendar} ${this.compiled.key}` : "si";
		if (key === this.stepsFor) return;
		this.stepsFor = key;
		const steps = this.steps();
		const keep =
			steps.find((s) => s.key === this.stepKey) ??
			steps.reduce((a, b) => (Math.abs(Math.log(b.seconds / this.step)) < Math.abs(Math.log(a.seconds / this.step)) ? b : a));
		this.stepKey = keep.key;
		this.step = keep.seconds;
		clear(this.stepSelect, steps.map((s) => h("option", { value: s.key, selected: s.key === keep.key }, s.label)));
	}

	private renderDate(): void {
		const t = this.t === null ? null : Math.round(this.t);
		const v = this.calendarView();
		this.tInput.hidden = v !== null;
		this.dateBtn.hidden = v === null;
		if (document.activeElement !== this.tInput) this.tInput.value = t === null ? "" : formatSiCounter(t);
		if (v && t !== null) this.dateLabel.showInstant(v, t);
		else {
			this.dateLabel.reset();
			this.dateLabel.showText("");
		}
	}

	private requestPositions(): void {
		if (!this.posLive || this.system === null || this.t === null) return;
		this.posLive.request({ system: this.system, t: this.t });
	}

	private togglePlay(): void {
		if (this.playing) this.stopPlay();
		else {
			this.playing = true;
			this.playBtn.replaceChildren(pauseIcon());
			this.lastFrame = performance.now();
			const tick = (now: number) => {
				if (!this.playing) return;
				// One step per second.
				this.setT((this.t ?? 0) + (this.step * (now - this.lastFrame)) / 1000);
				this.lastFrame = now;
				this.frame = requestAnimationFrame(tick);
			};
			this.frame = requestAnimationFrame(tick);
		}
	}

	private stopPlay(): void {
		this.playing = false;
		cancelAnimationFrame(this.frame);
		this.playBtn.replaceChildren(playIcon());
		if (this.t !== null) this.setT(Math.round(this.t));
	}

	// -----------------------------------------------------------------------
	// Drawing

	private setMode(mode: "top" | "3d"): void {
		this.mode = mode;
		this.modeSelect.value = mode;
		this.sizeSelect.hidden = mode !== "3d";
		this.orrery.style.display = mode === "3d" ? "none" : "";
		if (mode === "top") this.disposeSpace();
		this.writeRoute();
		this.draw();
	}

	/** Loads three.js and the 3D view the first time it is shown. */
	private loadSpace(): void {
		if (this.spaceLoading || this.spaceError) return;
		this.spaceLoading = import("./space.js")
			.then(({ SpaceView }) => {
				if (this.mode !== "3d") return;
				this.space = new SpaceView();
				this.orreryBox.prepend(this.space.element);
			})
			.catch((e: unknown) => {
				this.spaceError = `The 3D view can't start here: ${e instanceof Error ? e.message : String(e)}`;
			})
			.finally(() => {
				this.spaceLoading = null;
				this.draw();
			});
	}

	private disposeSpace(): void {
		this.space?.dispose();
		this.space = null;
	}

	private draw(): void {
		// The box is also observed resizing as it leaves the page: nothing to draw then.
		if (!this.element.isConnected) return;
		if (this.mode === "3d") {
			this.draw3d();
			return;
		}
		this.spaceNote.hidden = true;
		const a = this.astro;
		const p = this.positions;
		const focus = this.focusBody();
		this.upBtn.hidden = !focus || focus.given.parent === null;
		if (!a || !p || !focus || p.system !== this.system) {
			this.orrery.replaceChildren();
			return;
		}
		const rect = this.orreryBox.getBoundingClientRect();
		renderOrrery(this.orrery, {
			astro: a,
			positions: p,
			focus: focus.uuid,
			selected: this.selected,
			width: Math.max(200, rect.width),
			height: Math.max(200, rect.height),
			pick: (id) => this.select(id),
		});
	}

	private draw3d(): void {
		const a = this.astro;
		const p = this.positions;
		const focus = this.focusBody();
		this.upBtn.hidden = !focus || focus.given.parent === null;
		this.spaceNote.hidden = this.spaceError === null;
		this.spaceNote.textContent = this.spaceError ?? "";
		if (!this.space) {
			this.loadSpace();
			return;
		}
		const rect = this.orreryBox.getBoundingClientRect();
		this.space.resize(Math.max(200, rect.width), Math.max(200, rect.height));
		if (!a || !p || !focus || p.system !== this.system) return;
		this.space.update({
			astro: a,
			positions: p,
			focus: focus.uuid,
			selected: this.selected,
			sizes: this.sizes,
			pick: (id) => this.select(id),
		});
	}

	private renderTable(): void {
		const a = this.astro;
		if (!a || this.system === null) {
			clear(this.table);
			return;
		}
		const rows = a.bodies.filter((b) => b.system === this.system);
		const v = (x: number | null, dim: Parameters<typeof showValue>[1]) => (x === null ? "" : showShort(x, dim));
		clear(
			this.table,
			h(
				"table",
				{ class: "as-table" },
				h("thead", null, h("tr", null, ["Body", "Type", "Distance", "Year", "Eccentricity", "Day", "Mass", ""].map((t) => h("th", null, t)))),
				h(
					"tbody",
					null,
					rows.map((b) => {
						const d = b.derived;
						return h(
							"tr",
							{ class: b.uuid === this.selected ? "selected" : "", onclick: () => this.select(b.uuid) },
							h(
								"td",
								{ style: `padding-left: ${0.5 + b.depth * 1.2}rem` },
								h("button", { type: "button", class: "link" }, b.given.name),
							),
							h("td", null, typeLabel(b.given.class, b.given.subtype)),
							h("td", null, b.given.orbit ? v(valueOf(d, "semiMajorAxis"), "length") : b.given.class === "belt" ? `${v(valueOf(d, "innerRadius"), "length")}–${v(valueOf(d, "outerRadius"), "length")}` : "centre"),
							h("td", null, v(valueOf(d, "period"), "time")),
							h("td", null, b.given.orbit && valueOf(d, "eccentricity") !== null ? String(Number(valueOf(d, "eccentricity")!.toPrecision(4))) : ""),
							h("td", null, v(valueOf(d, "solarDay"), "time")),
							h("td", null, v(b.given.parent === null ? valueOf(d, "totalMass") : valueOf(d, "mass"), "mass")),
							h("td", { class: `as-warn${b.warnings.some((w) => w.severity === "error") ? " as-error" : ""}` }, b.warnings.length > 0 ? h("span", { role: "img", "aria-label": "Warnings", title: b.warnings.map((w) => w.message).join("\n") }, warningIcon()) : null),
						);
					}),
				),
			),
		);
	}

	private writeRoute(): void {
		const route = `#/a${this.selected ? `/${this.selected}` : ""}${this.selected && this.mode === "top" ? "/top" : ""}`;
		if (location.hash.startsWith("#/a") && location.hash !== route) history.replaceState(history.state, "", route);
	}
}
