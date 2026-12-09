// The astronomy viewport: docs/design/astronomy.md#display.
//
// One solar system at a time. The Display holds an orrery of the centred body's satellites on the
// shown day, or a 3D view of the whole system around it, and the system's bodies as an indented
// list. Everything else opens in the right column:
// - editors (Edit Mode only): System (name, home world, whose solar day is the timeline's day) and
//   Body (the selected body's fields);
// - viewers: System (the system at a glance) and Body (the selected body's whole sheet, given and
//   computed; it follows the Body editor's unsaved draft);
// - calculators: Distance, Sky position and Occultations.
// The shown day is this viewport's own state, starting at the timeline's current cursor; it steps
// and plays from the toolbar.
import type { AstronomyInfo, AstronomyPositions, BodyInfo, CompiledCalendarData, TimelineInfo, Uuid } from "@lorebat/protocol";
import { formatDay, type CalendarView } from "@lorebat/engine/calendar";
import type { OpenProject } from "../project.js";
import type { EditorEntry, Viewport } from "../shell.js";
import { clear, h, svg } from "../dom.js";
import { LiveQuery } from "../timeline/live.js";
import { BodyPanel, KIND_LABELS, type BodyPreview } from "./body-panel.js";
import { BodyViewer } from "./body-view.js";
import { DistanceCalculator } from "./distance-calc.js";
import { createSystem, SystemPanel } from "./system-panel.js";
import { renderOrrery } from "./orrery.js";
import { showShort, showValue } from "./quantity.js";
import { SystemViewer } from "./system-view.js";
import type { ScaleKind } from "./scale.js";
import type { SizeKind, SpaceView } from "./space.js";
import { OccultationCalculator, SkyCalculator } from "./sky-panel.js";

/** What opens in the right column. */
interface Panel {
	readonly element: HTMLElement;
	/** After the bodies, the system or the selection changed. */
	refresh(): void;
	/** After the shown day changed, for those that follow it. */
	dayChanged?(): void;
	/** Shown and hidden, for those that keep a live query. */
	open?(): void;
	close?(): void;
}

const STEPS: [string, number][] = [
	["1 day", 1],
	["10 days", 10],
	["100 days", 100],
	["1,000 days", 1000],
];

export class AstronomyViewport implements Viewport {
	readonly element: HTMLElement;
	readonly toolbar: Node[];
	readonly editors: EditorEntry[] = [
		{ id: "system", label: "System", kind: "editor" },
		{ id: "body", label: "Body", kind: "editor" },
		{ id: "system-view", label: "System", kind: "viewer" },
		{ id: "body-view", label: "Body", kind: "viewer" },
		{ id: "distance", label: "Distance", kind: "calculator" },
		{ id: "sky", label: "Sky position", kind: "calculator" },
		{ id: "occultations", label: "Occultations", kind: "calculator" },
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
	private day: number | null = null;
	private step = 10;
	private scale: ScaleKind = "log";
	private mode: "top" | "3d" = "top";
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
	private readonly dayInput = h("input", { type: "text", class: "int as-day", "aria-label": "Shown day" });
	private readonly dateLabel = h("span", { class: "as-date" });
	private readonly playBtn = h("button", { type: "button", title: "Play (Space)" }, "▶");
	private readonly orrery = svg("svg", { class: "as-orrery", role: "img", "aria-label": "Orrery" });
	private readonly orreryBox = h("div", { class: "as-orrery-box" }, this.orrery);
	private readonly upBtn = h("button", { type: "button", class: "as-up", title: "Show the body this one orbits" }, "↑ Out");
	private readonly spaceNote = h("div", { class: "as-space-note", hidden: true });
	private readonly modeSelect = h("select", { title: "View" }, h("option", { value: "top" }, "Top-down"), h("option", { value: "3d" }, "3D"));
	private readonly sizeSelect = h("select", { title: "Body sizes", hidden: true }, h("option", { value: "enlarged" }, "Enlarged bodies"), h("option", { value: "true" }, "True sizes"));
	private readonly table = h("div", { class: "as-tree" });
	private readonly empty = h("div", { class: "as-empty", hidden: true });

	private readonly bodyPanel: BodyPanel;
	private readonly systemPanel: SystemPanel;
	private readonly panels: Record<string, Panel>;
	/** The panel open in the right column. */
	private current: Panel | null = null;

	constructor(private readonly project: OpenProject) {
		const stepSelect = h("select", { title: "Step" }, STEPS.map(([label, n]) => h("option", { value: String(n), selected: n === this.step }, label)));
		stepSelect.addEventListener("change", () => (this.step = Number(stepSelect.value)));
		const scaleSelect = h("select", { title: "Scale" }, h("option", { value: "log", selected: true }, "Log scale"), h("option", { value: "linear" }, "To scale"));
		scaleSelect.addEventListener("change", () => {
			this.scale = scaleSelect.value as ScaleKind;
			this.draw();
		});
		this.systemSelect.addEventListener("change", () => {
			this.system = this.systemSelect.value;
			this.selected = this.system;
			this.update();
		});
		this.dayInput.addEventListener("change", () => {
			const n = Number(this.dayInput.value.trim().replace(/^−/, "-"));
			if (Number.isFinite(n)) this.setDay(n);
		});
		this.playBtn.addEventListener("click", () => this.togglePlay());
		this.upBtn.addEventListener("click", () => {
			const f = this.focusBody();
			if (f?.given.parent) this.select(f.given.parent);
		});
		this.modeSelect.addEventListener("change", () => this.setMode(this.modeSelect.value === "3d" ? "3d" : "top"));
		this.sizeSelect.addEventListener("change", () => {
			this.sizes = this.sizeSelect.value === "true" ? "true" : "enlarged";
			this.draw();
		});
		this.toolbar = [
			this.systemSelect,
			h("button", { type: "button", title: "Step back", onclick: () => this.setDay((this.day ?? 0) - this.step) }, "◀"),
			this.playBtn,
			h("button", { type: "button", title: "Step forward", onclick: () => this.setDay((this.day ?? 0) + this.step) }, "▶|"),
			stepSelect,
			h("label", { class: "as-day-label" }, "Day ", this.dayInput),
			this.dateLabel,
			h("button", { type: "button", title: "Go to the timeline's current day", onclick: () => this.timeline && this.setDay(this.timeline.cursors.current) }, "Now"),
			scaleSelect,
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
			day: () => this.day ?? 0,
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
			day: () => this.day,
			setDay: (d: number) => this.setDay(d),
			calendar: () => this.calendarView(),
		};
		this.panels = {
			system: this.systemPanel,
			body: this.bodyPanel,
			"system-view": new SystemViewer({ astronomy: () => this.astro, system: () => this.system, select: (id) => this.select(id) }),
			"body-view": new BodyViewer({ astronomy: () => this.astro, selected: () => this.selected, preview: () => this.preview }),
			distance: new DistanceCalculator({ client, astronomy: () => this.astro, system: () => this.system, day: () => this.day }),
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
		const mode = route[1] === "3d" ? "3d" : "top";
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
		if (this.day === null) this.setDay(i.cursors.current);
		void this.loadCalendar();
	}

	private astroChanged(a: AstronomyInfo): void {
		this.astro = a;
		const has = (id: Uuid | null) => id !== null && a.bodies.some((b) => b.uuid === id);
		if (!has(this.system) || !a.systems.includes(this.system!)) {
			const fromSelection = a.bodies.find((b) => b.uuid === this.selected)?.system ?? null;
			const fromHome = a.bodies.find((b) => b.uuid === a.home)?.system ?? null;
			this.system = fromSelection ?? fromHome ?? a.systems[0] ?? null;
		}
		if (!has(this.selected)) this.selected = this.system;
		this.update();
	}

	private async loadCalendar(): Promise<void> {
		const cal = this.timeline?.calendars[0];
		if (!cal || this.compiled?.key === cal.key) return;
		this.compiled = await this.project.client.query("calendar.compiled", { calendar: cal.id });
		this.renderDate();
	}

	private calendarView(): CalendarView | null {
		return this.compiled?.view ?? null;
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
	 * The body both views centre on: the selection if bodies orbit it, else the nearest body it
	 * orbits that has satellites, else the system. A body whose orbit can't be placed has no
	 * position, so the system is shown instead.
	 */
	private focusBody(): BodyInfo | null {
		const f = this.orbitedFocus();
		const system = this.astro?.bodies.find((b) => b.uuid === this.system) ?? null;
		if (f && this.positions && !this.positions.bodies.some((b) => b.uuid === f.uuid)) return system;
		return f ?? system;
	}

	private orbitedFocus(): BodyInfo | null {
		const a = this.astro;
		if (!a) return null;
		const sel = a.bodies.find((b) => b.uuid === this.selected && b.system === this.system);
		if (sel && sel.children.some((c) => a.bodies.find((b) => b.uuid === c)?.given.orbit)) return sel;
		let at = sel;
		while (at && at.given.parent) {
			const p = a.bodies.find((b) => b.uuid === at!.given.parent);
			if (!p) break;
			if (p.given.kind === "system" || p.children.some((c) => a.bodies.find((b) => b.uuid === c)?.given.orbit)) return p;
			at = p;
		}
		return a.bodies.find((b) => b.uuid === this.system) ?? null;
	}

	// -----------------------------------------------------------------------
	// Day

	private setDay(day: number): void {
		this.day = day;
		this.dayInput.value = Number.isInteger(day) ? String(day) : day.toFixed(2);
		this.renderDate();
		this.requestPositions();
		this.current?.dayChanged?.();
	}

	private renderDate(): void {
		const v = this.calendarView();
		this.dateLabel.textContent = v && this.day !== null ? formatDay(v, Math.floor(this.day)).text : "";
	}

	private requestPositions(): void {
		if (!this.posLive || this.system === null || this.day === null) return;
		this.posLive.request({ system: this.system, day: this.day });
	}

	private togglePlay(): void {
		if (this.playing) this.stopPlay();
		else {
			this.playing = true;
			this.playBtn.textContent = "⏸";
			this.lastFrame = performance.now();
			const tick = (now: number) => {
				if (!this.playing) return;
				// One step per second.
				this.setDay((this.day ?? 0) + (this.step * (now - this.lastFrame)) / 1000);
				this.lastFrame = now;
				this.frame = requestAnimationFrame(tick);
			};
			this.frame = requestAnimationFrame(tick);
		}
	}

	private stopPlay(): void {
		this.playing = false;
		cancelAnimationFrame(this.frame);
		this.playBtn.textContent = "▶";
		if (this.day !== null) this.setDay(Math.round(this.day));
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
		if (this.mode === "3d") {
			this.draw3d();
			return;
		}
		this.spaceNote.hidden = true;
		const a = this.astro;
		const p = this.positions;
		const focus = this.focusBody();
		this.upBtn.hidden = !focus || focus.given.kind === "system";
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
			scale: this.scale,
			width: Math.max(200, rect.width),
			height: Math.max(200, rect.height),
			pick: (id) => this.select(id),
		});
	}

	private draw3d(): void {
		const a = this.astro;
		const p = this.positions;
		const focus = this.focusBody();
		this.upBtn.hidden = !focus || focus.given.kind === "system";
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
			scale: this.scale,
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
		const ms = a.dayLengthMs;
		const rows = a.bodies.filter((b) => b.system === this.system);
		const v = (x: number | null, dim: Parameters<typeof showValue>[1]) => (x === null ? "" : showShort(x, dim, ms));
		clear(
			this.table,
			h(
				"table",
				{ class: "as-table" },
				h("thead", null, h("tr", null, ["Body", "Kind", "Distance", "Year", "Eccentricity", "Day", "Mass", ""].map((t) => h("th", null, t)))),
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
								b.uuid === a.home ? h("span", { class: "as-home", title: "Home world" }, " ⌂") : null,
							),
							h("td", null, KIND_LABELS[b.given.kind]),
							h("td", null, b.given.orbit ? v(d.semiMajorAxis, "length") : b.given.kind === "system" ? "" : "centre"),
							h("td", null, v(d.period, "time")),
							h("td", null, b.given.orbit && d.eccentricity !== null ? String(Number(d.eccentricity.toPrecision(4))) : ""),
							h("td", null, v(d.solarDay, "time")),
							h("td", null, b.given.kind === "system" ? v(d.totalMass || null, "mass") : v(d.mass || null, "mass")),
							h("td", { class: "as-warn" }, b.warnings.length > 0 ? h("span", { title: b.warnings.map((w) => w.message).join("\n") }, "⚠") : null),
						);
					}),
				),
			),
		);
	}

	private writeRoute(): void {
		const route = `#/a${this.selected ? `/${this.selected}` : ""}${this.selected && this.mode === "3d" ? "/3d" : ""}`;
		if (location.hash.startsWith("#/a") && location.hash !== route) history.replaceState(history.state, "", route);
	}
}
