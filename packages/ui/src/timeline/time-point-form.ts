// Between stored time points and what the time-point input shows: docs/design/timeline-system.md#time-points.
// Pure, so it is tested without a DOM. Dates are entered as shown in one calendar (era, year,
// month, day) and checked with the calendar leaf's inputDate.
import type { TimePoint, TimePointEndpoint } from "@lorebat/protocol";
import { dayToDate, eraChoices, formatDay, inputDate, OK, shownYear, type CalendarView } from "@lorebat/engine/calendar";

/** A date as typed. The year and day stay text so a half-typed value isn't lost. */
export interface DateFields {
	era: string | null;
	year: string;
	month: number;
	day: string;
}

export type EndKind = "exact" | "past" | "future";

export type PointState = "exact" | "bounded" | "past" | "future" | "unknown";

/** Every field the input shows; the ones the state doesn't use are kept for switching back. */
export interface PointForm {
	state: PointState;
	exact: DateFields;
	lo: { kind: EndKind; date: DateFields };
	hi: { kind: EndKind; date: DateFields };
}

export type PointResult =
	| { ok: true; point: TimePoint }
	/** `where` names the date at fault; `suggestion` is a day the user may take instead. */
	| { ok: false; where: "exact" | "lo" | "hi" | "range"; message: string; suggestion?: number };

/** The fields showing `day` in the calendar. */
export function fieldsFromDay(v: CalendarView, day: number): DateFields {
	const out = [0, 0, 0];
	if (dayToDate(v.tables, day, out) !== OK) return { era: eraChoices(v).at(-1) ?? null, year: "", month: 0, day: "" };
	const [y, m, d] = out as [number, number, number];
	const s = shownYear(v, y, day);
	return { era: s.era, year: String(s.n), month: m, day: String(d) };
}

/** The form showing a stored point. Dates the point lacks start at `fallbackDay`. */
export function formFromPoint(v: CalendarView, p: TimePoint, fallbackDay: number): PointForm {
	const at = (day: number) => fieldsFromDay(v, day);
	const fallback = at(fallbackDay);
	const end = (e: TimePointEndpoint): { kind: EndKind; date: DateFields } => (e.state === "exact" ? { kind: "exact", date: at(e.day) } : { kind: e.dir, date: fallback });
	switch (p.state) {
		case "exact":
			return { state: "exact", exact: at(p.day), lo: { kind: "exact", date: at(p.day) }, hi: { kind: "exact", date: at(p.day) } };
		case "bounded": {
			const lo = end(p.start);
			const hi = end(p.end);
			return { state: "bounded", exact: lo.kind === "exact" ? lo.date : fallback, lo, hi };
		}
		case "indeterminate":
			return { state: p.dir, exact: fallback, lo: { kind: "exact", date: fallback }, hi: { kind: "exact", date: fallback } };
		default:
			return { state: "unknown", exact: fallback, lo: { kind: "exact", date: fallback }, hi: { kind: "exact", date: fallback } };
	}
}

const REASONS: Record<string, string> = {
	noYearZero: "There is no year 0 in this era.",
	unknownEra: "Choose an era.",
	invalidDate: "This date doesn't exist in this calendar.",
};

/** The day the fields give, or why not. */
export function dayFromFields(v: CalendarView, f: DateFields): { ok: true; day: number } | { ok: false; message: string; suggestion?: number } {
	const n = toInt(f.year);
	const d = toInt(f.day);
	if (n === null) return { ok: false, message: "Enter a year." };
	if (d === null) return { ok: false, message: "Enter a day." };
	const r = inputDate(v, { era: f.era, n, month: f.month, day: d });
	if (r.ok) return r;
	if (r.reason === "wrongEra" && r.suggestion !== undefined) return { ok: false, message: `That day is ${formatDay(v, r.suggestion).text}.`, suggestion: r.suggestion };
	if (r.reason === "outsideSpan") return { ok: false, message: `That date is outside the timeline: choose ${r.dir === "past" ? "Past" : "Future"} instead.` };
	return { ok: false, message: REASONS[r.reason] ?? "This date isn't valid." };
}

/** The stored point the form gives, or what is wrong with it. */
export function pointFromForm(v: CalendarView, f: PointForm): PointResult {
	switch (f.state) {
		case "unknown":
			return { ok: true, point: { state: "unknown" } };
		case "past":
		case "future":
			return { ok: true, point: { state: "indeterminate", dir: f.state } };
		case "exact": {
			const r = dayFromFields(v, f.exact);
			return r.ok ? { ok: true, point: { state: "exact", day: r.day } } : { ...r, where: "exact" };
		}
		case "bounded": {
			if (f.lo.kind === "future") return { ok: false, where: "lo", message: "A range can't start in the indeterminate future." };
			if (f.hi.kind === "past") return { ok: false, where: "hi", message: "A range can't end in the indeterminate past." };
			const ends: TimePointEndpoint[] = [];
			for (const where of ["lo", "hi"] as const) {
				const e = f[where];
				if (e.kind !== "exact") {
					ends.push({ state: "indeterminate", dir: e.kind });
					continue;
				}
				const r = dayFromFields(v, e.date);
				if (!r.ok) return { ...r, where };
				ends.push({ state: "exact", day: r.day });
			}
			const [lo, hi] = ends as [TimePointEndpoint, TimePointEndpoint];
			if (lo.state === "exact" && hi.state === "exact" && lo.day > hi.day) return { ok: false, where: "range", message: "The range ends before it starts." };
			if (lo.state === "indeterminate" && hi.state === "indeterminate") return { ok: false, where: "range", message: "Give at least one end of the range a date." };
			return { ok: true, point: { state: "bounded", start: lo, end: hi } };
		}
	}
}

function toInt(text: string): number | null {
	const t = text.trim().replace(/^−/, "-");
	return /^-?\d+$/.test(t) ? Number(t) : null;
}

/** The earliest and latest day of a point, for the start-before-end hint. NaN when unknown. */
function bounds(p: TimePoint): [number, number] {
	const end = (e: TimePointEndpoint, past: number, future: number) => (e.state === "exact" ? e.day : e.dir === "past" ? past : future);
	switch (p.state) {
		case "exact":
			return [p.day, p.day];
		case "indeterminate":
			return p.dir === "past" ? [-Infinity, -Infinity] : [Infinity, Infinity];
		case "bounded":
			return [end(p.start, -Infinity, Infinity), end(p.end, -Infinity, Infinity)];
		default:
			return [NaN, NaN];
	}
}

/**
 * Why an event with these points is invalid (docs/design/timeline-system.md#validity), or null.
 * Invalid events can still be saved; they raise a warning.
 */
export function validityProblem(start: TimePoint, end: TimePoint): string | null {
	if (start.state === "indeterminate" && start.dir === "future") return "An event can't start in the indeterminate future.";
	if (end.state === "indeterminate" && end.dir === "past") return "An event can't end in the indeterminate past.";
	const [s0, s1] = bounds(start);
	const [e0, e1] = bounds(end);
	if (s0 > e0 || s1 > e1) return "The event ends before it starts.";
	return null;
}
