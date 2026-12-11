// Entering a date: docs/format/calendars/dates.md#year-numbering ("Input with named eras") and
// #day-and-date-conversion. The inverse of format.ts: an era, a year number as shown, a month
// index and a day of month give a day, or say why they don't.
import { dateToDay, yearOf } from "./convert.js";
import type { CalendarView, Era } from "./format.js";
import { instantIn } from "../time/clock.js";

export interface DateInput {
	/** The era's name as shown, or null for none. */
	era: string | null;
	/** The year number as shown in that era. */
	n: number;
	/** Month index. */
	month: number;
	/** Day of month, from 1. */
	day: number;
}

export type InputResult =
	| { ok: true; day: number }
	/** `suggestion` is the same day under its correct era, when the date exists but in another era. */
	| { ok: false; reason: "noYearZero" | "unknownEra" | "invalidDate" | "wrongEra"; suggestion?: number }
	/** A valid date outside the timeline's span: offer indeterminate past or future instead. */
	| { ok: false; reason: "outsideSpan"; dir: "past" | "future" };

/** The eras' names in display order, `null` standing for "no era" where the numbering allows it. */
export function eraChoices(v: CalendarView): (string | null)[] {
	const num = v.names.numbering;
	if (num.kind === "astronomical") return [null];
	if (num.kind === "era") return [num.before, num.after];
	const names: string[] = [];
	for (const e of num.eras) if (!names.includes(e.name)) names.push(e.name);
	return [num.before, ...names];
}

/** The day of a date entered as shown. */
export function inputDate(v: CalendarView, input: DateInput): InputResult {
	const { tables: c, names } = v;
	const num = names.numbering;
	const { n } = input;
	if (!Number.isInteger(n) || !Number.isInteger(input.day) || !Number.isInteger(input.month)) return { ok: false, reason: "invalidDate" };
	const day = (y: number) => dateToDay(c, y, input.month, input.day);
	const finish = (d: number): InputResult => {
		if (Number.isNaN(d)) return { ok: false, reason: "invalidDate" };
		if (d < c.spanMin) return { ok: false, reason: "outsideSpan", dir: "past" };
		if (d > c.spanMax) return { ok: false, reason: "outsideSpan", dir: "future" };
		return { ok: true, day: d };
	};

	if (num.kind === "astronomical") {
		if (input.era !== null) return { ok: false, reason: "unknownEra" };
		return finish(day(n));
	}
	if (num.kind === "era") {
		if (input.era !== num.before && input.era !== num.after) return { ok: false, reason: "unknownEra" };
		if (n < 1) return { ok: false, reason: "noYearZero" };
		return finish(day(input.era === num.after ? n : 1 - n));
	}

	// Named eras: y = Y(s) + n − firstYear, and the day must lie in that era.
	const eras = num.eras;
	const first: Era | undefined = eras[0];
	const containing = (d: number): number => {
		let i = -1;
		for (let k = 0; k < eras.length; k++) if (eras[k]!.startDay <= d) i = k;
		return i;
	};
	if (input.era === null || input.era === num.before) {
		if (input.era === null && num.before !== null && first) return { ok: false, reason: "unknownEra" };
		// Before the first era: astronomical without a `before` name, counted back from the first era with one.
		const y = input.era === null || !first ? n : yearOf(c, first.startDay) - n + 1;
		if (input.era !== null && n < 1) return { ok: false, reason: "noYearZero" };
		const d = day(y);
		if (Number.isNaN(d)) return finish(d);
		if (first && d >= first.startDay) return { ok: false, reason: "wrongEra", suggestion: d };
		return finish(d);
	}
	const candidates = eras.map((e, i) => [e, i] as const).filter(([e]) => e.name === input.era);
	if (candidates.length === 0) return { ok: false, reason: "unknownEra" };
	let suggestion: number | undefined;
	for (const [e, i] of candidates) {
		const d = day(yearOf(c, e.startDay) + n - e.firstYear);
		if (Number.isNaN(d)) continue;
		if (containing(d) === i) return finish(d);
		suggestion ??= d;
	}
	return suggestion === undefined ? { ok: false, reason: "invalidDate" } : { ok: false, reason: "wrongEra", suggestion };
}

export type InstantInputResult = { ok: true; t: number } | Exclude<InputResult, { ok: true }>;

/**
 * The instant of a date entered as shown, at local time `hours:minutes` (a local hour being 1/24
 * of the calendar's day), or at the first second of the day without a time.
 */
export function inputInstant(v: CalendarView, input: DateInput, time?: { hours: number; minutes: number }): InstantInputResult {
	const r = inputDate(v, input);
	if (!r.ok) return r;
	if (!time) return { ok: true, t: instantIn(v.clock, r.day, 0) };
	const { hours, minutes } = time;
	if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return { ok: false, reason: "invalidDate" };
	return { ok: true, t: instantIn(v.clock, r.day, (hours * 60 + minutes) / 1440) };
}
