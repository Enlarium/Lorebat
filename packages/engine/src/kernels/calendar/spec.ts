// The calendar kernel's inputs and compiled form: docs/format/calendars.md and
// docs/design/engine-boundary.md#kernel-conventions.
//
// The kernel counts the calendar's own days: local day 0 begins at its epoch instant, and a day is
// the mean solar day of the body it follows. The host turns instants into local days through the
// calendar's clock (../time/clock.ts), so `epochDay` is 0 in every spec the host builds.
//
// Numbers in, numbers out. The host turns a calendar entity into a CalendarSpec (month ids
// become indices, cycles become exact lengths in billionths of a day), and the kernel compiles
// it to typed arrays. Nothing in kernels/ imports anything outside kernels/.

/**
 * Local days: day 0 begins at the calendar's epoch instant (see ../time/clock.ts). The day
 * sentinels stand for the instant sentinels, and the days a calendar can represent lie between.
 */
export { PAST_DAY, FUTURE_DAY, MIN_DAY, MAX_DAY } from "../time/clock.js";

export const NANO = 1_000_000_000n;

export const SOLAR = 0;
export const LUNAR = 1;
export const LUNISOLAR = 2;
export type CalendarKind = typeof SOLAR | typeof LUNAR | typeof LUNISOLAR;

/** Month flags. */
export const F_INTERCALARY = 1;
export const F_LEAP = 2;
/** An intercalary month attached to the month after it. */
export const F_ATTACH_NEXT = 4;

/** Lunisolar year start rules. */
export const ON_OR_AFTER = 0;
export const NEAREST = 1;
export const ON_OR_BEFORE = 2;
export type YearStartRule = typeof ON_OR_AFTER | typeof NEAREST | typeof ON_OR_BEFORE;

export interface CalendarSpec {
	kind: CalendarKind;
	/** Mean intercalation; otherwise rules. */
	mean: boolean;
	epochDay: number;
	epochYear: number;
	epochWeekday: number;
	/** W, the number of weekdays. */
	weekdays: number;
	minYear: number;
	maxYear: number;
	/** The timeline span. */
	spanMin: number;
	spanMax: number;
	/** Base length per month; unused for mean lunar and lunisolar calendars. */
	monthBase: Int32Array;
	monthFlags: Uint8Array;
	/** Leap rules, four numbers each: every, offset, month index, days. */
	rules: Int32Array;
	/** Solar mean: the month that takes the year's extra days, else -1. */
	leapMonth: number;
	/** Cycle lengths in billionths of a day; 0n when the calendar follows none. */
	solarNano: bigint;
	lunarNano: bigint;
	/** φ and δ, in billionths of a day (see align.ts). */
	phaseNano: bigint;
	deltaNano: bigint;
	yearStartRule: YearStartRule;
}

/** A calendar compiled to tables, for every year with a day in the span or the range, plus the year after. */
export interface CompiledCalendar {
	/** The year of table index 0. */
	firstYear: number;
	/** The number of years in the table. */
	years: number;
	/** First day of each year; `years + 1` entries. */
	yearStart: Int32Array;
	/** Month-sequence months from the start of epochYear to the start of each year; `years + 1` entries. */
	monthsBefore: Float64Array;
	/** Each year's row in `patterns`. */
	yearPattern: Uint32Array;
	/** Distinct per-year month lengths, `monthCount` numbers per row. */
	patterns: Int32Array;
	monthCount: number;
	monthFlags: Uint8Array;
	epochDay: number;
	epochYear: number;
	epochWeekday: number;
	weekdays: number;
	minYear: number;
	maxYear: number;
	spanMin: number;
	spanMax: number;
}

/** Status codes. 0 is success. */
export const OK = 0;
export const NO_REGULAR_MONTH = 1;
export const BAD_WEEKDAYS = 2;
export const BAD_RULE = 3;
export const BAD_RANGE = 4;
export const BAD_STRUCTURE = 5;
export const BAD_ALIGNMENT = 6;
export const BAD_MONTH_LENGTH = 7;
export const BAD_INTERCALARY_ORDER = 8;
export const OUT_OF_RANGE = 9;
export const TOO_LARGE = 10;

const MESSAGES: Record<number, string> = {
	[OK]: "ok",
	[NO_REGULAR_MONTH]: "has no regular month that is not a leap month",
	[BAD_WEEKDAYS]: "has no weekdays, or an epochWeekday that is not one of them",
	[BAD_RULE]: "has a leap rule with every < 1, an offset outside 0 to every − 1, or a month that isn't one of its own",
	[BAD_RANGE]: "has minYear > maxYear, or a timeline span with minDay > maxDay",
	[BAD_STRUCTURE]: "has fields that don't match its kind and intercalation",
	[BAD_ALIGNMENT]: "is aligned to its cycles, but its epochDay holds no instant of the governing cycle (or no matching solar instant)",
	[BAD_MONTH_LENGTH]: "gives some month a length below its minimum in a year it must compute",
	[BAD_INTERCALARY_ORDER]: "has an intercalary month attached to the previous month after one attached to the next",
	[OUT_OF_RANGE]: "must compute days outside the days the engine can represent",
	[TOO_LARGE]: "covers too many years to compile",
};

export function statusMessage(status: number): string {
	return MESSAGES[status] ?? `failed with status ${status}`;
}
