// Between stored time points and what the time-point input shows: docs/format/time-points.md.
// Pure, so it is tested without a DOM. Moments are entered either as shown in one calendar (era,
// year, month, day and an optional local hh:mm), checked with the calendar leaf's inputInstant, or,
// with no calendar shown, as a counter value (t = 12 d 06:00, 3.5 yr, …) read by parseCounter.
import type { TimePoint, TimePointEndpoint } from "@lorebat/protocol";
import { dayAt, dayToDate, eraChoices, formatCounter, formatInstant, inputInstant, instantIn, OK, parseCounter, shownYear, timeOfDay, timeText, type CalendarView } from "@lorebat/engine/calendar";

/** What moments are entered in: a calendar, or the counter (null). */
export type Reckoning = CalendarView | null;

/** A moment as typed. Text stays text so a half-typed value isn't lost. */
export interface DateFields {
	era: string | null;
	year: string;
	month: number;
	day: string;
	/** Local hh:mm, or empty for the start of the day. */
	time: string;
	/** The counter text, used when no calendar is shown. */
	counter: string;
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
	/** `where` names the date at fault; `suggestion` is an instant the user may take instead. */
	| { ok: false; where: "exact" | "lo" | "hi" | "range"; message: string; suggestion?: number };

/** The fields showing instant `t`: the calendar's date and local time, or the counter. */
export function fieldsFromInstant(v: Reckoning, t: number): DateFields {
	if (!v) return { era: null, year: "", month: 0, day: "", time: "", counter: formatCounter(t) };
	const day = dayAt(v, t);
	const out = [0, 0, 0];
	if (dayToDate(v.tables, day, out) !== OK) return { era: eraChoices(v).at(-1) ?? null, year: "", month: 0, day: "", time: "", counter: "" };
	const [y, m, d] = out as [number, number, number];
	const s = shownYear(v, y, day);
	const fraction = timeOfDay(v.clock, t);
	return { era: s.era, year: String(s.n), month: m, day: String(d), time: fraction > 0 ? timeText(fraction) : "", counter: "" };
}

/** The form showing a stored point. Moments the point lacks start at `fallback`. */
export function formFromPoint(v: Reckoning, p: TimePoint, fallback: number): PointForm {
	const at = (t: number) => fieldsFromInstant(v, t);
	const fb = at(fallback);
	const end = (e: TimePointEndpoint): { kind: EndKind; date: DateFields } => (e.state === "exact" ? { kind: "exact", date: at(e.t) } : { kind: e.dir, date: fb });
	switch (p.state) {
		case "exact":
			return { state: "exact", exact: at(p.t), lo: { kind: "exact", date: at(p.t) }, hi: { kind: "exact", date: at(p.t) } };
		case "bounded": {
			const lo = end(p.start);
			const hi = end(p.end);
			return { state: "bounded", exact: lo.kind === "exact" ? lo.date : fb, lo, hi };
		}
		case "indeterminate":
			return { state: p.dir, exact: fb, lo: { kind: "exact", date: fb }, hi: { kind: "exact", date: fb } };
		default:
			return { state: "unknown", exact: fb, lo: { kind: "exact", date: fb }, hi: { kind: "exact", date: fb } };
	}
}

const REASONS: Record<string, string> = {
	noYearZero: "There is no year 0 in this era.",
	unknownEra: "Choose an era.",
	invalidDate: "This date doesn't exist in this calendar.",
};

/** Reads hh:mm (or a bare hour); empty is no time. */
export function parseTime(text: string): { hours: number; minutes: number } | null | undefined {
	const m = /^\s*(\d{1,2})(?:\s*:\s*(\d{1,2}))?\s*$/.exec(text);
	if (text.trim() === "") return undefined;
	if (!m) return null;
	const hours = Number(m[1]);
	const minutes = Number(m[2] ?? 0);
	return hours <= 23 && minutes <= 59 ? { hours, minutes } : null;
}

/** The instant the fields give, or why not. */
export function instantFromFields(v: Reckoning, f: DateFields): { ok: true; t: number } | { ok: false; message: string; suggestion?: number } {
	if (!v) {
		const t = parseCounter(f.counter);
		return t === null ? { ok: false, message: "Enter a time since t = 0, such as 12 d 06:00 or 3.5 yr." } : { ok: true, t };
	}
	const n = toInt(f.year);
	const d = toInt(f.day);
	if (n === null) return { ok: false, message: "Enter a year." };
	if (d === null) return { ok: false, message: "Enter a day." };
	const time = parseTime(f.time);
	if (time === null) return { ok: false, message: "Enter the time as hh:mm, or leave it empty." };
	const r = inputInstant(v, { era: f.era, n, month: f.month, day: d }, time);
	if (r.ok) return r;
	if (r.reason === "wrongEra" && r.suggestion !== undefined) {
		const t = instantIn(v.clock, r.suggestion, time ? (time.hours * 60 + time.minutes) / 1440 : 0);
		return { ok: false, message: `That day is ${formatInstant(v, t, false).text}.`, suggestion: t };
	}
	if (r.reason === "outsideSpan") return { ok: false, message: `That date is outside the timeline: choose ${r.dir === "past" ? "Past" : "Future"} instead.` };
	return { ok: false, message: REASONS[r.reason] ?? "This date isn't valid." };
}

/** The stored point the form gives, or what is wrong with it. */
export function pointFromForm(v: Reckoning, f: PointForm): PointResult {
	switch (f.state) {
		case "unknown":
			return { ok: true, point: { state: "unknown" } };
		case "past":
		case "future":
			return { ok: true, point: { state: "indeterminate", dir: f.state } };
		case "exact": {
			const r = instantFromFields(v, f.exact);
			return r.ok ? { ok: true, point: { state: "exact", t: r.t } } : { ...r, where: "exact" };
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
				const r = instantFromFields(v, e.date);
				if (!r.ok) return { ...r, where };
				ends.push({ state: "exact", t: r.t });
			}
			const [lo, hi] = ends as [TimePointEndpoint, TimePointEndpoint];
			if (lo.state === "exact" && hi.state === "exact" && lo.t > hi.t) return { ok: false, where: "range", message: "The range ends before it starts." };
			if (lo.state === "indeterminate" && hi.state === "indeterminate") return { ok: false, where: "range", message: "Give at least one end of the range a date." };
			return { ok: true, point: { state: "bounded", start: lo, end: hi } };
		}
	}
}

function toInt(text: string): number | null {
	const t = text.trim().replace(/^−/, "-");
	return /^-?\d+$/.test(t) ? Number(t) : null;
}

/** A stored point as read: its moment in the calendar or on the counter, or its state. */
export function describePoint(v: Reckoning, p: TimePoint): string {
	const moment = (t: number) => (v ? formatInstant(v, t, timeOfDay(v.clock, t) > 0).text : formatCounter(t));
	const end = (e: TimePointEndpoint) => (e.state === "exact" ? moment(e.t) : e.dir === "past" ? "Past" : "Future");
	switch (p.state) {
		case "exact":
		case "indeterminate":
			return end(p);
		case "bounded":
			return `Between ${end(p.start)} and ${end(p.end)}`;
		default:
			return "Unknown";
	}
}

/** The earliest and latest instant of a point, for the start-before-end hint. NaN when unknown. */
function bounds(p: TimePoint): [number, number] {
	const end = (e: TimePointEndpoint, past: number, future: number) => (e.state === "exact" ? e.t : e.dir === "past" ? past : future);
	switch (p.state) {
		case "exact":
			return [p.t, p.t];
		case "indeterminate":
			return p.dir === "past" ? [-Infinity, -Infinity] : [Infinity, Infinity];
		case "bounded":
			return [end(p.start, -Infinity, Infinity), end(p.end, -Infinity, Infinity)];
		default:
			return [NaN, NaN];
	}
}

/**
 * Why an event with these points is invalid (docs/timeline/events.md#validity), or null.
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
