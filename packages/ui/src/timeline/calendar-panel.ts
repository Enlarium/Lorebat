// The Calendars editor: docs/timeline/calendar-editor.md and
// docs/format/calendars/editing.md.
//
// The panel lists the timeline's calendars and edits one as a local draft. Every change is
// checked by calendar.preview, which also gives the year preview; Save sends one calendar.edit,
// after the user chooses keep labels or keep moments. Rule-based calendars only for now.
//
// A calendar follows bodies (docs/format/calendars/astronomical.md): the body
// whose orbit is its year and the satellite whose synodic period is its month. Its day is the
// mean solar day of the world it is kept on: the year's body, or the satellite's parent for a
// lunar calendar. Its epoch is an instant, entered in the calendar the timeline shows.
import type { EngineClient, Subscription } from "@lorebat/client";
import type { AstronomyInfo, CalendarDraft, CalendarPreview, EntityData, MonthDraft, Uuid } from "@lorebat/protocol";
import { valueOf } from "@lorebat/engine/orbits";
import { dayOf, formatCounter, formatDay, formatDuration, monthLength, monthStart, startOf, weekday, yearOf, yearStart, type CalendarView } from "@lorebat/engine/calendar";
import { clear, h } from "../dom.js";
import { addIcon, calendarIcon, nextIcon, previousIcon, unsavedIcon } from "../icons.js";
import { run } from "../commands.js";
import { button, checkbox, choose, field, intInput, listEditor, select, textInput } from "../ui/form.js";
import { confirmDialog, promptDialog } from "../ui/dialog.js";
import type { UtilityPart, UtilityRemove, UtilityState, Utility } from "../utility/utility.js";
import { pickPage } from "../wiki/picker.js";
import { TimePointInput } from "./time-point-input.js";
import type { Reckoning } from "./time-point-form.js";

export interface CalendarPanelHost {
	readonly client: EngineClient;
	/** The timeline's calendars, in order. */
	calendars(): { id: Uuid; name: string }[];
	/** The calendar the timeline shows. */
	shown(): Uuid | null;
	/** The instant at the centre of the timeline, where the preview starts. */
	centerInstant(): number;
	/** What the timeline shows moments in, for the epoch: null for the counter, undefined while it loads. */
	reckoning(): Reckoning | undefined;
}

type Numbering = CalendarDraft["yearNumbering"]["kind"];

export class CalendarPanel implements Utility {
	readonly id = "calendars";
	readonly label = "Calendars";
	readonly kind = "editor" as const;
	readonly commit = "draft" as const;
	readonly icon = calendarIcon;
	readonly element = h("div", { class: "calendar-panel" });
	readonly edit: UtilityPart = this;
	private update: () => void = () => undefined;
	private readonly list = h("div", { class: "cal-list" });
	private readonly form = h("div", { class: "cal-form" });
	private readonly previewBox = h("div", { class: "cal-preview" });

	private selected: Uuid | null = null;
	private sub: Subscription<(EntityData | null)[]> | null = null;
	private stored: CalendarDraft | null = null;
	private draft: CalendarDraft | null = null;
	private dirty = false;
	private preview: CalendarPreview | null = null;
	private previewYear: number | null = null;
	private previewTimer = 0;
	private previewSerial = 0;
	private eventNames = new Map<Uuid, string>();
	private astro: AstronomyInfo | null = null;
	private readonly skyBox = h("section");

	constructor(private readonly host: CalendarPanelHost) {
		this.element.append(this.list, this.form, this.previewBox);
	}

	bind(update: () => void): void {
		this.update = update;
	}

	state(): UtilityState {
		return { dirty: this.dirty, valid: this.preview?.ok ?? false, message: this.dirty && this.preview && !this.preview.ok ? "The calendar has problems, listed below." : "" };
	}

	remove(): UtilityRemove | null {
		const cal = this.host.calendars().find((c) => c.id === this.selected);
		if (!cal || this.host.calendars().length < 2) return null;
		return { label: "Delete calendar", confirm: `Delete the calendar ${cal.name}? Days on the timeline don't change.`, run: () => this.remove1(cal) };
	}

	/** Called when the panel opens, and when the timeline's calendars change. */
	refresh(): void {
		const cals = this.host.calendars();
		if (this.selected === null || !cals.some((c) => c.id === this.selected)) {
			const next = this.host.shown() ?? cals[0]?.id ?? null;
			if (next) void this.select(next);
		}
		this.renderList();
	}

	close(): void {
		this.sub?.close();
		this.sub = null;
		this.selected = null;
		this.stored = this.draft = null;
		this.dirty = false;
	}

	private renderList(): void {
		this.update();
		const cals = this.host.calendars();
		const current = cals.find((c) => c.id === this.selected);
		clear(
			this.list,
			h(
				"ul",
				null,
				cals.map((c) =>
					h(
						"li",
						null,
						h("button", { type: "button", class: "cal-entry", "aria-pressed": String(c.id === this.selected), onclick: () => void this.select(c.id) }, c.name, c.id === this.selected && this.dirty ? [" ", unsavedIcon()] : null),
					),
				),
			),
			h(
				"div",
				{ class: "cal-list-actions" },
				button([addIcon(), " New"], () => void this.create(null)),
				current ? button("Duplicate", () => void this.create(current)) : null,
			),
		);
	}

	private async select(id: Uuid): Promise<void> {
		if (id === this.selected) return;
		if (this.dirty && !(await confirmDialog("Discard your changes to this calendar?", "Discard"))) return;
		this.selected = id;
		this.dirty = false;
		this.stored = this.draft = null;
		this.preview = null;
		this.renderList();
		clear(this.form, h("p", { class: "hint" }, "Loading…"));
		if (this.sub) await this.sub.update({ ids: [id] });
		else {
			this.sub = await this.host.client.subscribe("entity.get", { ids: [id] });
			this.sub.onChange((r) => this.loaded(r));
		}
		if (this.selected === id) this.loaded(this.sub.current);
	}

	/** The stored calendar arrived or changed: show it, unless the user has unsaved changes. */
	private loaded(r: (EntityData | null)[]): void {
		const e = r[0];
		if (!e || e.uuid !== this.selected || e.type !== "calendar") return;
		const fields: Record<string, unknown> = structuredClone(e);
		for (const k of ["uuid", "type", "version"]) delete fields[k];
		this.stored = fields as unknown as CalendarDraft;
		if (this.dirty) return;
		this.draft = structuredClone(this.stored);
		void this.loadEventNames();
		void this.loadBodies();
		this.renderForm();
		this.schedulePreview(0);
	}

	private async loadEventNames(): Promise<void> {
		const yn = this.draft?.yearNumbering;
		if (yn?.kind !== "eras") return;
		const ids = yn.boundaries.map((b) => b.event).filter((id) => !this.eventNames.has(id));
		if (ids.length === 0) return;
		const found = await this.host.client.query("entity.get", { ids });
		found.forEach((e, i) => this.eventNames.set(ids[i]!, e ? String(e["name"]) : "(missing event)"));
		this.renderForm();
	}

	// -----------------------------------------------------------------------
	// Editing

	/** A field changed the draft. `structural` redraws the form (lists, selects). */
	private changed(structural = false): void {
		this.dirty = true;
		if (structural) this.renderForm();
		this.renderList();
		this.updateButtons();
		this.schedulePreview();
	}

	private updateButtons(): void {
		this.update();
	}

	revert(): void {
		if (!this.stored) return;
		this.draft = structuredClone(this.stored);
		this.dirty = false;
		this.renderForm();
		this.renderList();
		this.schedulePreview(0);
	}

	private async loadBodies(): Promise<void> {
		this.astro = await this.host.client.query("astronomy.info", {});
		if (this.draft && this.draft.intercalation !== "mean") this.renderSky(this.draft, () => this.changed(true));
	}

	/** The bodies the calendar follows: its year from a body orbiting a star, its month from a satellite of it. */
	private renderSky(d: CalendarDraft, re: () => void): void {
		const a = this.astro;
		if (!a) {
			clear(this.skyBox, h("h3", null, "Astronomy"), h("p", { class: "hint" }, "Loading…"));
			return;
		}
		const byId = new Map(a.bodies.map((b) => [b.uuid, b]));
		// The world the calendar is kept on gives its day.
		const world = d.kind === "lunar" && !d.body ? byId.get(byId.get(d.satellite ?? "")?.given.parent ?? "") : byId.get(d.body ?? "");
		const daySeconds = world ? valueOf(world.derived, "solarDay") : null;
		const days = (s: number | null) => (s === null ? "" : daySeconds ? `${(s / daySeconds).toFixed(6)} days of ${world!.given.name}` : formatDuration(s, false));
		// Bodies that orbit their light: their orbit is a year.
		const planets = a.bodies.filter((b) => b.derived.light !== null && b.derived.light === b.given.parent);
		const satellites = a.bodies.filter((b) => (d.body ? b.given.parent === d.body : planets.some((p) => p.uuid === b.given.parent)));
		const none = ["", "None"] as const;
		const yearOptional = d.kind === "lunar";
		const year = byId.get(d.body ?? "");
		const month = byId.get(d.satellite ?? "");
		clear(
			this.skyBox,
			h("h3", null, "Astronomy"),
			h("p", { class: "hint" }, "The body whose orbit is the year, and the satellite whose month, seen from that body, is the month. The calendar's day is the mean solar day of the world it is kept on."),
			field(
				"Year from",
				select([...(yearOptional || !d.body ? [none] : []), ...planets.map((b) => [b.uuid, b.given.name] as const)], d.body ?? "", (v) => {
					if (v === "") delete d.body;
					else d.body = v;
					if (d.satellite && byId.get(d.satellite)?.given.parent !== d.body && d.body) delete d.satellite;
					this.renderSky(d, re);
					re();
				}),
				h("span", { class: "hint" }, year ? days(valueOf(year.derived, "period")) : ""),
			),
			d.kind === "solar"
				? null
				: field(
						"Month from",
						select([...(d.satellite ? [] : [none]), ...satellites.map((b) => [b.uuid, b.given.name] as const)], d.satellite ?? "", (v) => {
							if (v === "") delete d.satellite;
							else d.satellite = v;
							this.renderSky(d, re);
							re();
						}),
						h("span", { class: "hint" }, month ? days(valueOf(month.derived, "synodicPeriod")) : ""),
					),
			h(
				"p",
				{ class: world && !daySeconds ? "hint validity" : "hint" },
				!world
					? "Choose a body: the calendar takes its day from it."
					: daySeconds
						? `A day is ${world.given.name}'s mean solar day: ${dayText(daySeconds)}.`
						: `${world.given.name} has no solar day (it is tidally locked, or its spin is unknown), so the calendar has no day.`,
			),
		);
	}

	/** The epoch, entered as the timeline shows moments; the counter while that loads. */
	private epochInput(d: CalendarDraft, ch: () => void): HTMLElement {
		const shown = this.host.reckoning() ?? null;
		const input = new TimePointInput(
			shown,
			{ state: "exact", t: d.epoch },
			d.epoch,
			(p) => {
				if (p.state !== "exact") return;
				d.epoch = p.t;
				ch();
			},
			{ exactOnly: true },
		);
		return input.element;
	}

		private renderForm(): void {
		const d = this.draft;
		if (!d) return;
		this.updateButtons();
		if (d.intercalation === "mean") {
			clear(this.form, h("p", { class: "hint" }, `${d.name} follows the mean year and month of its bodies. Calendars like this can't be edited here yet.`));
			return;
		}
		const ch = () => this.changed();
		const re = () => this.changed(true);
		this.renderSky(d, re);
		clear(
			this.form,
			h(
				"section",
				null,
				field(
					"Name",
					textInput(d.name, (v) => {
						d.name = v;
						ch();
					}),
				),
				field(
					"Kind",
					select(
						[
							["solar", "Solar"],
							["lunar", "Lunar"],
							["lunisolar", "Lunisolar"],
						],
						d.kind,
						(v) => {
							d.kind = v;
							// A solar calendar has no month from a satellite.
							if (v === "solar") delete d.satellite;
							this.renderSky(d, re);
							re();
						},
					),
					h("span", { class: "hint" }, "Leap days by rules"),
				),
			),
			this.skyBox,
			h(
				"section",
				null,
				h("h3", null, "Epoch"),
				h("p", { class: "hint" }, "The moment a year starts, and the weekday of the day it starts."),
				field("Starts", this.epochInput(d, ch)),
				field(
					"Year",
					intInput(d.epochYear, (v) => {
						d.epochYear = v;
						ch();
					}),
				),
				field(
					"Weekday",
					select(
						d.weekdays.map((w, i) => [String(i), w || `Day ${i + 1}`] as const),
						String(d.epochWeekday),
						(v) => {
							d.epochWeekday = Number(v);
							ch();
						},
					),
				),
			),
			this.numberingSection(d, ch, re),
			h(
				"section",
				null,
				h("h3", null, "Range"),
				h("p", { class: "hint" }, "The years this calendar shows and accepts."),
				field(
					"From year",
					intInput(d.range.minYear, (v) => {
						d.range.minYear = v;
						ch();
					}),
				),
				field(
					"To year",
					intInput(d.range.maxYear, (v) => {
						d.range.maxYear = v;
						ch();
					}),
				),
			),
			this.monthsSection(d, ch, re),
			h(
				"section",
				null,
				h("h3", null, "Weekdays"),
				listEditor({
					items: d.weekdays,
					min: 1,
					addLabel: "Add weekday",
					create: () => `Day ${d.weekdays.length + 1}`,
					onChange: (items) => {
						d.weekdays = items;
						d.epochWeekday = Math.min(d.epochWeekday, items.length - 1);
						re();
					},
					row: (w, i) => [
						textInput(w, (v) => {
							d.weekdays[i] = v;
							ch();
						}),
					],
				}),
			),
			this.leapSection(d, ch, re),
		);
	}

	private numberingSection(d: CalendarDraft, ch: () => void, re: () => void): HTMLElement {
		const yn = d.yearNumbering;
		const kinds: [Numbering, string][] = [
			["astronomical", "Plain numbers (year 0 exists)"],
			["era", "Two eras, before and after year 1"],
			["eras", "Named eras that begin at events"],
		];
		const rows: (HTMLElement | null)[] = [
			field(
				"Years",
				select(kinds, yn.kind, (k) => {
					d.yearNumbering = k === "astronomical" ? { kind: k } : k === "era" ? { kind: k, before: "BC", after: "AD" } : { kind: k, boundaries: [] };
					re();
				}),
			),
		];
		if (yn.kind === "era") {
			rows.push(
				field(
					"Before",
					textInput(yn.before, (v) => {
						yn.before = v;
						ch();
					}),
				),
				field(
					"After",
					textInput(yn.after, (v) => {
						yn.after = v;
						ch();
					}),
				),
			);
		}
		if (yn.kind === "eras") {
			rows.push(
				field(
					"Before the first",
					textInput(
						yn.before ?? "",
						(v) => {
							if (v.trim() === "") delete yn.before;
							else yn.before = v;
							ch();
						},
						{ placeholder: "plain numbers" },
					),
				),
				listEditor<{ name: string; event: Uuid; firstYear?: number }>({
					items: yn.boundaries,
					addLabel: "Add era",
					create: () => ({ name: `Era ${yn.boundaries.length + 1}`, event: "" }),
					onChange: (items) => {
						yn.boundaries = items;
						re();
						const added = items.find((b) => b.event === "");
						if (added) void this.pickEraEvent(added);
					},
					row: (b) => [
						textInput(b.name, (v) => {
							b.name = v;
							ch();
						}, { "aria-label": "Era name" }),
						button(b.event ? (this.eventNames.get(b.event) ?? "…") : "Choose event", () => void this.pickEraEvent(b), { class: "link", title: "The event whose start begins the era" }),
						intInput(b.firstYear ?? 1, (v) => {
							if (v === 1) delete b.firstYear;
							else b.firstYear = v;
							ch();
						}, { title: "The number of its first year", "aria-label": "First year" }),
					],
				}),
			);
		}
		return h("section", null, h("h3", null, "Year numbering"), ...rows);
	}

	private async pickEraEvent(b: { event: Uuid }): Promise<void> {
		const ref = await pickPage(this.host.client, { title: "The era begins with the start of…", types: ["event"] });
		if (!ref) return;
		b.event = ref.id;
		this.eventNames.set(ref.id, ref.title);
		this.changed(true);
	}

	private monthsSection(d: CalendarDraft, ch: () => void, re: () => void): HTMLElement {
		return h(
			"section",
			null,
			h("h3", null, "Months"),
			h("p", { class: "hint" }, "Intercalary months hold days outside the regular months; leap months exist only in years a leap rule gives them days."),
			listEditor<MonthDraft>({
				items: d.months,
				min: 1,
				addLabel: "Add month",
				create: () => ({ id: crypto.randomUUID(), name: `Month ${d.months.length + 1}`, length: 30 }),
				onChange: (items) => {
					d.months = items;
					// Rules for a removed month go with it.
					const ids = new Set(items.map((m) => m.id));
					d.leapRules = d.leapRules.filter((r) => ids.has(r.month));
					re();
				},
				row: (m) => [
					textInput(m.name, (v) => {
						m.name = v;
						ch();
					}, { "aria-label": "Month name", class: "month-name" }),
					intInput(m.length ?? 0, (v) => {
						m.length = v;
						ch();
					}, { "aria-label": "Days", title: "Days in a common year", class: "int short" }),
					h(
						"label",
						{ class: "flag", title: "Days outside any regular month" },
						checkbox(m.intercalary === true, (v) => {
							if (v) {
								m.intercalary = true;
								delete m.leap;
							} else {
								delete m.intercalary;
								delete m.attach;
							}
							re();
						}),
						"intercalary",
					),
					h(
						"label",
						{ class: "flag", title: "Exists only in years a leap rule gives it days" },
						checkbox(m.leap === true, (v) => {
							if (v) {
								m.leap = true;
								delete m.intercalary;
								delete m.attach;
							} else delete m.leap;
							re();
						}),
						"leap",
					),
					m.intercalary
						? select(
								[
									["previous", "after previous"],
									["next", "before next"],
								],
								m.attach ?? "previous",
								(v) => {
									if (v === "previous") delete m.attach;
									else m.attach = v;
									ch();
								},
								{ title: "The month it counts with for month arithmetic" },
							)
						: null,
				],
			}),
		);
	}

	private leapSection(d: CalendarDraft, ch: () => void, re: () => void): HTMLElement {
		const months = d.months.map((m) => [m.id, m.name || "(unnamed)"] as const);
		return h(
			"section",
			null,
			h("h3", null, "Leap rules"),
			h("p", { class: "hint" }, "Every rule that matches a year adds its days to its month: every 4, then −1 every 100, then +1 every 400 gives the Gregorian rule. A year matches when (year − offset) is a multiple of every."),
			listEditor({
				items: d.leapRules,
				addLabel: "Add leap rule",
				create: () => ({ every: 4, offset: 0, month: d.months.at(-1)!.id, days: 1 }),
				onChange: (items) => {
					d.leapRules = items;
					re();
				},
				row: (r) => [
					"every",
					intInput(r.every, (v) => {
						r.every = v;
						ch();
					}, { class: "int short", "aria-label": "Every" }),
					"years, offset",
					intInput(r.offset, (v) => {
						r.offset = v;
						ch();
					}, { class: "int short", "aria-label": "Offset" }),
					":",
					intInput(r.days, (v) => {
						r.days = v;
						ch();
					}, { class: "int short", "aria-label": "Days" }),
					"days to",
					select(months, r.month, (v) => {
						r.month = v;
						ch();
					}),
				],
			}),
		);
	}

	// -----------------------------------------------------------------------
	// Preview

	private schedulePreview(delay = 250): void {
		clearTimeout(this.previewTimer);
		this.previewTimer = window.setTimeout(() => void this.runPreview(), delay);
	}

	private async runPreview(): Promise<void> {
		const d = this.draft;
		if (!d) return;
		const serial = ++this.previewSerial;
		let result: CalendarPreview;
		try {
			result = await this.host.client.query("calendar.preview", { draft: d, ...(this.selected ? { calendar: this.selected } : {}) });
		} catch (e) {
			result = { ok: false, problems: [e instanceof Error ? e.message : String(e)] };
		}
		if (serial !== this.previewSerial) return;
		this.preview = result;
		this.updateButtons();
		this.renderPreview();
	}

	private renderPreview(): void {
		const p = this.preview;
		if (!p) return clear(this.previewBox);
		if (!p.ok) {
			clear(this.previewBox, h("h3", null, "Preview"), h("ul", { class: "problems" }, p.problems.map((m) => h("li", { class: "error" }, m))));
			return;
		}
		const v = p.view as unknown as CalendarView;
		const t = v.tables;
		const first = t.firstYear;
		const last = t.firstYear + t.years - 1;
		const center = yearOf(t, dayOf(v.clock, this.host.centerInstant()));
		let y = this.previewYear ?? (Number.isNaN(center) ? Math.max(first, Math.min(last, t.epochYear)) : center);
		y = Math.max(first, Math.min(last, y));
		this.previewYear = y;
		const go = (dy: number) => {
			this.previewYear = y + dy;
			this.renderPreview();
		};
		const start = yearStart(t, y);
		const length = yearStart(t, y + 1) - start;
		const rows = v.names.months.map((m, i) => {
			const len = monthLength(t, y, i);
			const from = monthStart(t, y, i);
			return h(
				"tr",
				{ class: len === 0 ? "empty" : m.intercalary ? "intercalary" : "" },
				h("td", null, m.name),
				h("td", { class: "num" }, String(len)),
				h("td", null, len > 0 ? (v.names.weekdays[weekday(t, from)] ?? "") : "—"),
			);
		});
		const yearBox = h("input", { type: "text", inputMode: "numeric", class: "int", value: String(y), "aria-label": "Preview year" });
		yearBox.addEventListener("change", () => {
			const n = Number(yearBox.value);
			if (Number.isInteger(n)) {
				this.previewYear = n;
				this.renderPreview();
			}
		});
		clear(
			this.previewBox,
			h("h3", null, "Preview"),
			h("div", { class: "cal-year-nav" }, button(previousIcon(), () => go(-1), { disabled: y <= first, class: "icon", title: "Previous year" }), yearBox, button(nextIcon(), () => go(1), { disabled: y >= last, class: "icon", title: "Next year" })),
			h("p", { class: "hint" }, `Starts ${formatDay(v, start).text}, ${v.names.weekdays[weekday(t, start)] ?? ""}; ${length} days, from ${formatCounter(startOf(v.clock, start), false)}.`),
			h("table", { class: "cal-months" }, h("thead", null, h("tr", null, h("th", null, "Month"), h("th", null, "Days"), h("th", null, "Starts on"))), h("tbody", null, rows)),
		);
	}

	// -----------------------------------------------------------------------
	// Commands

	async save(): Promise<boolean> {
		const d = this.draft;
		const id = this.selected;
		if (!d || !id || !this.preview?.ok) return false;
		const mode = await choose("Save the calendar", "Days already on the timeline can keep their dates or their place.", [
			["keepLabels", "Keep labels", "Every date keeps its year, month and day; events may move on the timeline."],
			["keepMoments", "Keep moments", "Events stay where they are on the timeline; some show new dates."],
		] as const);
		if (!mode) return false;
		const r = await run(this.host.client, "calendar.edit", { calendar: id, value: d, mode });
		if (r.status !== "committed") return false;
		this.dirty = false;
		this.renderList();
		if (this.sub) this.loaded(this.sub.current);
		return true;
	}

	private async create(template: { id: Uuid; name: string } | null): Promise<void> {
		if (this.dirty && !(await confirmDialog("Discard your changes to this calendar?", "Discard"))) return;
		const name = await promptDialog("Name of the new calendar", template ? `${template.name} (copy)` : "");
		if (!name) return;
		const r = await run(this.host.client, "calendar.create", { name, ...(template ? { template: template.id } : {}) });
		if (r.status !== "committed" || !r.created[0]) return;
		this.dirty = false;
		await this.select(r.created[0]);
	}

	private async remove1(cal: { id: Uuid; name: string }): Promise<void> {
		const r = await run(this.host.client, "calendar.delete", { calendar: cal.id });
		if (r.status !== "committed") return;
		this.dirty = false;
		this.selected = null;
		this.refresh();
	}
}

/** A day length as hours, minutes and seconds: "24 h", "30 h 12 min 4.5 s". */
function dayText(seconds: number): string {
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = Math.round((seconds % 60) * 1000) / 1000;
	return [`${h} h`, m ? `${m} min` : "", s ? `${s} s` : ""].filter(Boolean).join(" ");
}
