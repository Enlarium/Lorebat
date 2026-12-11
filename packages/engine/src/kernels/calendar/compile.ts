// Compiling a calendar to tables, with its computability checks:
// docs/format/calendars/definition.md and
// docs/format/calendars/dates.md#day-and-date-conversion (Compiled form).
import { mod } from "./nano.js";
import { meanYear, monthLengthsAt, monthsBetween, regularPresent, yearStartAt } from "./structure.js";
import {
	BAD_INTERCALARY_ORDER,
	BAD_MONTH_LENGTH,
	BAD_RANGE,
	BAD_RULE,
	BAD_STRUCTURE,
	BAD_WEEKDAYS,
	F_ATTACH_NEXT,
	F_INTERCALARY,
	F_LEAP,
	LUNAR,
	MAX_DAY,
	MIN_DAY,
	NANO,
	NO_REGULAR_MONTH,
	OK,
	OUT_OF_RANGE,
	SOLAR,
	TOO_LARGE,
	type CalendarSpec,
	type CompiledCalendar,
} from "./spec.js";

/** The most years a table may hold. */
export const MAX_YEARS = 1 << 24;

export type CompileResult = { status: typeof OK; compiled: CompiledCalendar } | { status: number; compiled: null };

const failed = (status: number): CompileResult => ({ status, compiled: null });

/** The checks that need no year: docs/format/calendars/definition.md. */
export function checkStatic(s: CalendarSpec): number {
	const n = s.monthBase.length;
	let regularNonLeap = 0;
	let leap = 0;
	let intercalary = 0;
	for (let m = 0; m < n; m++) {
		const f = s.monthFlags[m]!;
		if (f & F_INTERCALARY) intercalary++;
		else if (f & F_LEAP) leap++;
		else regularNonLeap++;
	}
	if (regularNonLeap === 0) return NO_REGULAR_MONTH;
	if (s.weekdays < 1 || s.epochWeekday < 0 || s.epochWeekday >= s.weekdays) return BAD_WEEKDAYS;
	if (s.minYear > s.maxYear || s.spanMin > s.spanMax) return BAD_RANGE;
	if (s.spanMin < MIN_DAY || s.spanMax > MAX_DAY) return OUT_OF_RANGE;
	for (let i = 0; i < s.rules.length; i += 4) {
		const every = s.rules[i]!;
		const offset = s.rules[i + 1]!;
		const month = s.rules[i + 2]!;
		if (every < 1 || offset < 0 || offset >= every || month < 0 || month >= n) return BAD_RULE;
	}
	if (!s.mean) return OK;
	if (s.rules.length > 0) return BAD_STRUCTURE;
	if (s.kind === SOLAR) {
		if (s.solarNano <= NANO || s.leapMonth < 0 || s.leapMonth >= n) return BAD_STRUCTURE;
		let sum = 0n;
		for (const b of s.monthBase) sum += BigInt(b);
		if (sum * NANO > s.solarNano) return BAD_STRUCTURE;
	} else if (s.kind === LUNAR) {
		if (s.lunarNano <= NANO || leap > 0 || intercalary > 0) return BAD_STRUCTURE;
	} else {
		if (s.solarNano <= NANO || s.lunarNano <= NANO || s.solarNano < s.lunarNano) return BAD_STRUCTURE;
		if (leap !== 1 || intercalary > 0 || BigInt(regularNonLeap) !== s.solarNano / s.lunarNano) return BAD_STRUCTURE;
	}
	return OK;
}

/** Y(d) by binary search on the closed-form year starts, or NaN if it can't be bracketed. */
export function yearOfClosed(s: CalendarSpec, day: number): number {
	const len = meanYear(s);
	const guess = s.epochYear + Math.floor((day - s.epochDay) / (len > 0 ? len : 1));
	if (!Number.isFinite(guess)) return NaN;
	let lo = guess;
	let hi = guess + 1;
	let step = 1;
	for (let i = 0; yearStartAt(s, lo) > day; i++) {
		if (i > 64) return NaN;
		hi = lo;
		lo -= step;
		step *= 2;
	}
	step = 1;
	for (let i = 0; yearStartAt(s, hi) <= day; i++) {
		if (i > 64) return NaN;
		lo = hi;
		hi += step;
		step *= 2;
	}
	// yearStart(lo) <= day < yearStart(hi)
	while (hi - lo > 1) {
		const mid = Math.floor((lo + hi) / 2);
		if (yearStartAt(s, mid) <= day) lo = mid;
		else hi = mid;
	}
	return lo;
}

export function compile(s: CalendarSpec): CompileResult {
	const status = checkStatic(s);
	if (status !== OK) return failed(status);
	const n = s.monthBase.length;

	const startMin = yearStartAt(s, s.minYear);
	const endMax = yearStartAt(s, s.maxYear + 1) - 1;
	if (startMin < MIN_DAY || endMax > MAX_DAY || startMin > endMax) return failed(OUT_OF_RANGE);
	const ySpanMin = yearOfClosed(s, s.spanMin);
	const ySpanMax = yearOfClosed(s, s.spanMax);
	if (Number.isNaN(ySpanMin) || Number.isNaN(ySpanMax)) return failed(BAD_MONTH_LENGTH);
	const firstYear = Math.min(ySpanMin, s.minYear);
	const lastYear = Math.max(ySpanMax, s.maxYear);
	const years = lastYear - firstYear + 1;
	if (years > MAX_YEARS) return failed(TOO_LARGE);

	const yearStart = new Int32Array(years + 1);
	const monthsBefore = new Float64Array(years + 1);
	const yearPattern = new Uint32Array(years);
	const rows: number[] = [];
	const rowOf = new Map<string, number>();
	// For the intercalary order check: the state after each (state, pattern) pair.
	const order = new Map<number, number>();
	let state = 0;

	const lengths = new Int32Array(n);
	let day = yearStartAt(s, firstYear);
	if (day < -2147483648) return failed(OUT_OF_RANGE);
	let months = monthsBetween(s, s.epochYear, firstYear);
	for (let i = 0; i < years; i++) {
		const y = firstYear + i;
		yearStart[i] = day;
		monthsBefore[i] = months;
		monthLengthsAt(s, y, lengths);
		let total = 0;
		for (let m = 0; m < n; m++) {
			const len = lengths[m]!;
			const min = s.monthFlags[m]! & (F_INTERCALARY | F_LEAP) ? 0 : 1;
			if (len < min) return failed(BAD_MONTH_LENGTH);
			total += len;
		}
		const key = lengths.join(",");
		let row = rowOf.get(key);
		if (row === undefined) {
			row = rowOf.size;
			rowOf.set(key, row);
			for (const len of lengths) rows.push(len);
		}
		yearPattern[i] = row;
		const memo = row * 2 + state;
		let next = order.get(memo);
		if (next === undefined) {
			next = runOrder(s, lengths, state);
			order.set(memo, next);
		}
		if (next < 0) return failed(BAD_INTERCALARY_ORDER);
		state = next;
		day += total;
		months += regularPresent(s, lengths);
	}
	if (day > 2147483647) return failed(OUT_OF_RANGE);
	yearStart[years] = day;
	monthsBefore[years] = months;

	return {
		status: OK,
		compiled: {
			firstYear,
			years,
			yearStart,
			monthsBefore,
			yearPattern,
			patterns: Int32Array.from(rows),
			monthCount: n,
			monthFlags: Uint8Array.from(s.monthFlags),
			epochDay: s.epochDay,
			epochYear: s.epochYear,
			epochWeekday: mod(s.epochWeekday, s.weekdays),
			weekdays: s.weekdays,
			minYear: s.minYear,
			maxYear: s.maxYear,
			spanMin: s.spanMin,
			spanMax: s.spanMax,
		},
	};
}

/**
 * Runs the intercalary order rule over one year's present months. State 1 means a month
 * attached `next` was seen since the last regular month. Returns the state after the year,
 * or -1 if a month attached `previous` follows one attached `next`.
 */
function runOrder(s: CalendarSpec, lengths: Int32Array, state: number): number {
	for (let m = 0; m < lengths.length; m++) {
		if (lengths[m]! === 0) continue;
		const f = s.monthFlags[m]!;
		if (!(f & F_INTERCALARY)) state = 0;
		else if (f & F_ATTACH_NEXT) state = 1;
		else if (state === 1) return -1;
	}
	return state;
}
