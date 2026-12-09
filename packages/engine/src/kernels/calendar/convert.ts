// Day and date conversion on a compiled calendar: docs/format/calendars.md#day-and-date-conversion
// and #weekdays. A date is (year, month index, day of month from 1).
import { mod } from "./nano.js";
import { OK, OUT_OF_RANGE, type CompiledCalendar } from "./spec.js";

/** The table index of the year holding `day`, or -1 if the day is outside the table. */
export function yearIndex(c: CompiledCalendar, day: number): number {
	const ys = c.yearStart;
	if (day < ys[0]! || day >= ys[c.years]!) return -1;
	let lo = 0;
	let hi = c.years;
	while (hi - lo > 1) {
		const mid = (lo + hi) >>> 1;
		if (ys[mid]! <= day) lo = mid;
		else hi = mid;
	}
	return lo;
}

/** The year holding `day`, or NaN outside the table. */
export function yearOf(c: CompiledCalendar, day: number): number {
	const i = yearIndex(c, day);
	return i < 0 ? NaN : c.firstYear + i;
}

/** The first day of year y, or NaN if y is outside the table. y may be the year after the last. */
export function yearStart(c: CompiledCalendar, y: number): number {
	const i = y - c.firstYear;
	return i < 0 || i > c.years ? NaN : c.yearStart[i]!;
}

export function yearLength(c: CompiledCalendar, y: number): number {
	return yearStart(c, y + 1) - yearStart(c, y);
}

/** The length of month m in year y, or NaN if either is outside the table. */
export function monthLength(c: CompiledCalendar, y: number, m: number): number {
	const i = y - c.firstYear;
	if (i < 0 || i >= c.years || m < 0 || m >= c.monthCount) return NaN;
	return c.patterns[c.yearPattern[i]! * c.monthCount + m]!;
}

/** Writes (year, month, day) of `day` into out[0..2]. */
export function dayToDate(c: CompiledCalendar, day: number, out: Int32Array | number[]): number {
	const i = yearIndex(c, day);
	if (i < 0) return OUT_OF_RANGE;
	let o = day - c.yearStart[i]!;
	const row = c.yearPattern[i]! * c.monthCount;
	let m = 0;
	for (; m < c.monthCount - 1; m++) {
		const len = c.patterns[row + m]!;
		if (o < len) break;
		o -= len;
	}
	out[0] = c.firstYear + i;
	out[1] = m;
	out[2] = o + 1;
	return OK;
}

/** The day of a valid date in the calendar's range, or NaN for an invalid one. */
export function dateToDay(c: CompiledCalendar, y: number, m: number, d: number): number {
	if (y < c.minYear || y > c.maxYear) return NaN;
	const len = monthLength(c, y, m);
	if (!(d >= 1 && d <= len)) return NaN;
	const i = y - c.firstYear;
	const row = c.yearPattern[i]! * c.monthCount;
	let day = c.yearStart[i]!;
	for (let k = 0; k < m; k++) day += c.patterns[row + k]!;
	return day + d - 1;
}

/** The first day of month m in year y (the day it would start on, even if it has no days), or NaN. */
export function monthStart(c: CompiledCalendar, y: number, m: number): number {
	const i = y - c.firstYear;
	if (i < 0 || i >= c.years || m < 0 || m >= c.monthCount) return NaN;
	const row = c.yearPattern[i]! * c.monthCount;
	let day = c.yearStart[i]!;
	for (let k = 0; k < m; k++) day += c.patterns[row + k]!;
	return day;
}

/** The weekday index of `day`. */
export function weekday(c: CompiledCalendar, day: number): number {
	return mod(day - c.epochDay + c.epochWeekday, c.weekdays);
}

/** The first and last day of the calendar's range. */
export function rangeDays(c: CompiledCalendar): [number, number] {
	return [yearStart(c, c.minYear), yearStart(c, c.maxYear + 1) - 1];
}
