// A time point entered in one calendar: a state (exact, range, past, future, unknown), then
// dates as shown in the calendar (era, year, month, day). The logic is in time-point-form.ts.
import type { TimePoint } from "@lorebat/protocol";
import { eraChoices, formatDay, weekday, type CalendarView } from "@lorebat/engine/calendar";
import { clear, h } from "../dom.js";
import { dayFromFields, fieldsFromDay, formFromPoint, pointFromForm, type DateFields, type EndKind, type PointForm, type PointState } from "./time-point-form.js";

const STATES: [PointState, string][] = [
	["exact", "On a day"],
	["bounded", "Between two days"],
	["past", "Indeterminate past"],
	["future", "Indeterminate future"],
	["unknown", "Unknown"],
];

const ENDS: [EndKind, string][] = [
	["exact", "on"],
	["past", "the past"],
	["future", "the future"],
];

export class TimePointInput {
	readonly element = h("div", { class: "tp-input" });
	private form: PointForm;
	private readonly message = h("div", { class: "tp-message" });
	/** Where each date shows its weekday. */
	private shown = new WeakMap<DateFields, HTMLElement>();

	/**
	 * `onCommit` gets each valid point the user settles on: a change of state or of a select, or
	 * a typed field that loses focus. With `exactOnly`, only a date is entered, with no state.
	 */
	constructor(
		private view: CalendarView,
		point: TimePoint,
		private readonly fallbackDay: number,
		private readonly onCommit: (p: TimePoint) => void,
		private readonly opts: { exactOnly?: boolean } = {},
	) {
		this.form = formFromPoint(view, point, fallbackDay);
		this.render();
	}

	/** The point the fields give now, or null when they don't give a valid one. */
	value(): TimePoint | null {
		const r = pointFromForm(this.view, this.form);
		return r.ok ? r.point : null;
	}

	/** Shows a stored point, unless the user is typing in this input. */
	set(point: TimePoint, view = this.view): void {
		if (this.element.contains(document.activeElement) && view === this.view) return;
		this.view = view;
		this.form = formFromPoint(view, point, this.fallbackDay);
		this.render();
	}

	private render(): void {
		const f = this.form;
		const state = h(
			"select",
			{ class: "tp-state", "aria-label": "Kind of date" },
			STATES.map(([v, label]) => h("option", { value: v, selected: v === f.state }, label)),
		);
		state.addEventListener("change", () => {
			f.state = state.value as PointState;
			this.render();
			this.commit();
		});
		const rows: Node[] = this.opts.exactOnly ? [] : [state];
		if (f.state === "exact") rows.push(this.dateRow(f.exact));
		if (f.state === "bounded") {
			rows.push(this.endRow("From", f.lo), this.endRow("to", f.hi));
		}
		rows.push(this.message);
		clear(this.element, rows);
		this.check();
	}

	private endRow(label: string, end: PointForm["lo"]): HTMLElement {
		const kind = h(
			"select",
			{ "aria-label": `${label} kind` },
			ENDS.map(([v, l]) => h("option", { value: v, selected: v === end.kind }, l)),
		);
		kind.addEventListener("change", () => {
			end.kind = kind.value as EndKind;
			this.render();
			this.commit();
		});
		return h("div", { class: "tp-end" }, h("span", { class: "tp-end-label" }, label), kind, end.kind === "exact" ? this.dateRow(end.date) : null);
	}

	private dateRow(d: DateFields): HTMLElement {
		const v = this.view;
		const eras = eraChoices(v);
		const typed = (value: string, set: (s: string) => void, attrs: Record<string, unknown>) => {
			const el = h("input", { type: "text", inputMode: "numeric", value, ...attrs });
			el.addEventListener("input", () => {
				set(el.value);
				this.check();
			});
			el.addEventListener("change", () => this.commit());
			el.addEventListener("keydown", (e) => {
				if (e.key === "Enter") this.commit();
			});
			return el;
		};
		const month = h(
			"select",
			{ "aria-label": "Month" },
			v.names.months.map((m, i) => h("option", { value: String(i), selected: i === d.month }, m.name)),
		);
		month.addEventListener("change", () => {
			d.month = Number(month.value);
			this.check();
			this.commit();
		});
		let era: HTMLSelectElement | null = null;
		if (eras.length > 1 || eras[0] !== null) {
			era = h(
				"select",
				{ "aria-label": "Era" },
				eras.map((e) => h("option", { value: e ?? "", selected: e === d.era }, e ?? "—")),
			);
			era.addEventListener("change", () => {
				d.era = era!.value === "" ? null : era!.value;
				this.check();
				this.commit();
			});
		}
		const year = typed(d.year, (s) => (d.year = s), { class: "tp-year", "aria-label": "Year", placeholder: "year" });
		const day = typed(d.day, (s) => (d.day = s), { class: "tp-day", "aria-label": "Day", placeholder: "day" });
		const shown = h("span", { class: "tp-shown" });
		this.shown.set(d, shown);
		// Named eras come before the year ("Reiwa 1"), two eras after it ("1970 AD").
		const eraFirst = v.names.numbering.kind === "eras";
		return h("div", { class: "tp-date" }, eraFirst ? era : null, year, eraFirst ? null : era, month, day, shown);
	}

	/** Updates the message and each date's weekday, without committing. */
	private check(): void {
		const f = this.form;
		const dates = f.state === "exact" ? [f.exact] : f.state === "bounded" ? [f.lo, f.hi].filter((e) => e.kind === "exact").map((e) => e.date) : [];
		for (const d of dates) {
			const shown = this.shown.get(d);
			if (!shown) continue;
			const r = dayFromFields(this.view, d);
			shown.textContent = r.ok ? this.view.names.weekdays[weekday(this.view.tables, r.day)] ?? "" : "";
		}
		const r = pointFromForm(this.view, f);
		clear(this.message);
		this.element.classList.toggle("invalid", !r.ok);
		if (r.ok) return;
		this.message.append(r.message);
		if (r.suggestion !== undefined) {
			const day = r.suggestion;
			this.message.append(
				" ",
				h(
					"button",
					{
						type: "button",
						class: "link",
						onclick: () => {
							const fields = fieldsFromDay(this.view, day);
							const target = r.where === "lo" ? f.lo.date : r.where === "hi" ? f.hi.date : f.exact;
							Object.assign(target, fields);
							this.render();
							this.commit();
						},
					},
					`Use ${formatDay(this.view, day).text}`,
				),
			);
		}
	}

	private commit(): void {
		const p = this.value();
		if (p) this.onCommit(p);
	}
}

