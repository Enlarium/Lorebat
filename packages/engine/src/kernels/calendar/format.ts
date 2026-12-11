// Formatting days for display: docs/format/calendars/dates.md#year-numbering (Outside the range or the span).
// The string half of the calendar leaf; the arithmetic it uses is in convert.ts.
import { dayToDate, rangeDays, weekday, yearOf } from "./convert.js";
import { FUTURE_DAY, PAST_DAY, type CompiledCalendar } from "./spec.js";
import { dayOf, timeOfDay, type Clock } from "../time/clock.js";
import { FUTURE, PAST } from "../time/instant.js";

export interface MonthName {
	name: string;
	intercalary: boolean;
	leap: boolean;
	attach: "previous" | "next";
}

export interface Era {
	/** The exact day the era begins. */
	startDay: number;
	name: string;
	firstYear: number;
}

export type Numbering =
	| { kind: "astronomical" }
	| { kind: "era"; before: string; after: string }
	/** `eras` sorted by startDay; on a tie the later boundary comes last. */
	| { kind: "eras"; before: string | null; eras: Era[] };

export interface CalendarNames {
	calendarName: string;
	months: MonthName[];
	weekdays: string[];
	numbering: Numbering;
}

/** What the UI and the engine need to format and tick days in one calendar. */
export interface CalendarView {
	tables: CompiledCalendar;
	names: CalendarNames;
	/** Instants to the calendar's local days: its epoch and day length. */
	clock: Clock;
}

/** A year as shown: its number and its era, if the numbering has one. */
export interface ShownYear {
	n: number;
	era: string | null;
	/** True when the era's name is written before the number. */
	eraFirst: boolean;
}

/** The latest era starting on or before `day`, or null. */
export function eraAt(eras: Era[], day: number): Era | null {
	let lo = 0;
	let hi = eras.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (eras[mid]!.startDay <= day) lo = mid + 1;
		else hi = mid;
	}
	return lo === 0 ? null : eras[lo - 1]!;
}

/** How year y shows on `day` (a day of that year: named eras can change mid-year). */
export function shownYear(v: CalendarView, y: number, day: number): ShownYear {
	const num = v.names.numbering;
	if (num.kind === "astronomical") return { n: y, era: null, eraFirst: false };
	if (num.kind === "era") return y >= 1 ? { n: y, era: num.after, eraFirst: false } : { n: 1 - y, era: num.before, eraFirst: false };
	const era = eraAt(num.eras, day);
	if (era) return { n: y - yearOf(v.tables, era.startDay) + era.firstYear, era: era.name, eraFirst: true };
	const first = num.eras[0];
	if (num.before !== null && first) return { n: yearOf(v.tables, first.startDay) - y + 1, era: num.before, eraFirst: true };
	return { n: y, era: null, eraFirst: false };
}

export function yearText(s: ShownYear): string {
	if (s.era === null) return String(s.n);
	return s.eraFirst ? `${s.era} ${s.n}` : `${s.n} ${s.era}`;
}

export interface DayDisplay {
	/** The whole date, such as "1970 AD Jan 1", "Shōwa 64 Jan 7", "after Reckoning" or "Past". */
	text: string;
	/** Null for a sentinel, or a day outside the calendar's range. */
	date: { year: number; month: number; day: number; yearText: string; monthName: string; weekday: string } | null;
	outside: "past" | "future" | "before" | "after" | null;
}

const scratch = [0, 0, 0];

export function formatDay(v: CalendarView, day: number): DayDisplay {
	const c = v.tables;
	if (day <= PAST_DAY) return { text: "Past", date: null, outside: "past" };
	if (day >= FUTURE_DAY) return { text: "Future", date: null, outside: "future" };
	const [first, last] = rangeDays(c);
	if (day < first) return { text: `before ${v.names.calendarName}`, date: null, outside: "before" };
	if (day > last) return { text: `after ${v.names.calendarName}`, date: null, outside: "after" };
	dayToDate(c, day, scratch);
	const [y, m, d] = scratch as [number, number, number];
	const yt = yearText(shownYear(v, y, day));
	const monthName = v.names.months[m]?.name ?? String(m);
	return {
		text: `${yt} ${monthName} ${d}`,
		date: { year: y, month: m, day: d, yearText: yt, monthName, weekday: v.names.weekdays[weekday(c, day)] ?? "" },
		outside: null,
	};
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A local time of day as hh:mm, a local hour being 1/24 of the calendar's day. */
export function timeText(fraction: number): string {
	const minutes = Math.min(24 * 60 - 1, Math.floor(fraction * 24 * 60 + 1e-9));
	return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** The local day an instant falls in. */
export function dayAt(v: CalendarView, t: number): number {
	return dayOf(v.clock, t);
}

/**
 * An instant as a date of the calendar, with the local time of day unless `withTime` is false or
 * the instant has no date (a sentinel, or outside the calendar's range).
 */
export function formatInstant(v: CalendarView, t: number, withTime = true): DayDisplay {
	if (t <= PAST) return { text: "Past", date: null, outside: "past" };
	if (t >= FUTURE) return { text: "Future", date: null, outside: "future" };
	const d = formatDay(v, dayOf(v.clock, t));
	if (!withTime || d.date === null) return d;
	return { ...d, text: `${d.text} ${timeText(timeOfDay(v.clock, t))}` };
}
