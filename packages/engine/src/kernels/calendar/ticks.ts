// Labelled ticks for the timeline's date column, in one calendar.
import { monthLength, monthStart, rangeDays, weekday, yearIndex, yearOf } from "./convert.js";
import { shownYear, yearText, type CalendarView } from "./format.js";
import { F_INTERCALARY } from "./spec.js";
import { dayOf, startOf } from "../time/clock.js";

export type Granularity =
	| { unit: "day"; step: number }
	| { unit: "week"; step: 1 }
	| { unit: "month"; step: number }
	| { unit: "year"; step: number };

export interface Tick {
	day: number;
	label: string;
	major: boolean;
}

export const TICK_LIMIT = 5000;

/**
 * The ticks between `from` and `to`, inclusive, that lie in both the timeline span and the
 * calendar's range. Null if there would be more than `limit`.
 */
export function ticks(v: CalendarView, from: number, to: number, g: Granularity, limit = TICK_LIMIT): Tick[] | null {
	const c = v.tables;
	const [first, last] = rangeDays(c);
	const lo = Math.max(from, first, c.spanMin);
	const hi = Math.min(to, last, c.spanMax);
	const out: Tick[] = [];
	if (lo > hi) return out;
	const iFirst = yearIndex(c, lo);
	const iLast = yearIndex(c, hi);
	const step = Math.max(1, Math.floor(g.step));
	const push = (day: number, label: string, major: boolean) => {
		if (day < lo || day > hi) return true;
		const prev = out[out.length - 1];
		if (prev && prev.day === day) {
			if (major && !prev.major) out[out.length - 1] = { day, label, major };
			return true;
		}
		out.push({ day, label, major });
		return out.length <= limit;
	};
	const yearLabel = (y: number, day: number) => yearText(shownYear(v, y, day));
	const monthName = (m: number) => v.names.months[m]?.name ?? String(m);

	if (g.unit === "year") {
		const num = v.names.numbering;
		const eras = num.kind === "eras" ? num.eras.filter((e) => e.startDay >= lo && e.startDay <= hi) : [];
		let e = 0;
		for (let i = iFirst; i <= iLast; i++) {
			const y = c.firstYear + i;
			const day = c.yearStart[i]!;
			// Eras that begin before this year's start, inside the window.
			while (e < eras.length && eras[e]!.startDay < day) {
				const era = eras[e++]!;
				if (!push(era.startDay, yearLabel(yearOf(c, era.startDay), era.startDay), true)) return null;
			}
			const shown = shownYear(v, y, day);
			const eraStart = num.kind === "era" && y === 1;
			const startsEra = e < eras.length && eras[e]!.startDay === day;
			if (startsEra) e++;
			if (shown.n % step === 0 || eraStart || startsEra) {
				if (!push(day, yearText(shown), eraStart || startsEra || shown.n % (step * 10) === 0)) return null;
			}
		}
		while (e < eras.length) {
			const era = eras[e++]!;
			if (!push(era.startDay, yearLabel(yearOf(c, era.startDay), era.startDay), true)) return null;
		}
		return out;
	}

	if (g.unit === "week") {
		let day = lo + ((c.weekdays - weekday(c, lo)) % c.weekdays);
		for (; day <= hi; day += c.weekdays) {
			const i = yearIndex(c, day);
			const y = c.firstYear + i;
			// The month the week starts in, and whether a month starts within the week.
			let m = 0;
			let o = day - c.yearStart[i]!;
			for (; m < c.monthCount - 1; m++) {
				const len = monthLength(c, y, m);
				if (o < len) break;
				o -= len;
			}
			const len = monthLength(c, y, m);
			const major = o === 0 || o + c.weekdays > len;
			if (!push(day, `${monthName(m)} ${o + 1}`, major)) return null;
		}
		return out;
	}

	for (let i = iFirst; i <= iLast; i++) {
		const y = c.firstYear + i;
		const ys = c.yearStart[i]!;
		let regular = 0;
		let firstOfYear = true;
		for (let m = 0; m < c.monthCount; m++) {
			const len = monthLength(c, y, m);
			if (len === 0) continue;
			const start = monthStart(c, y, m);
			const intercalary = (c.monthFlags[m]! & F_INTERCALARY) !== 0;
			const label = start === ys ? `${yearLabel(y, start)} ${monthName(m)}` : monthName(m);
			if (g.unit === "month") {
				const r = intercalary ? -1 : regular++;
				const due = firstOfYear || (intercalary ? step === 1 : r % step === 0);
				if (due && !push(start, label, firstOfYear)) return null;
			} else {
				if (start + len - 1 < lo || start > hi) {
					firstOfYear = false;
					continue;
				}
				if (!push(start, `${label} 1`, true)) return null;
				for (let d = 1 + step; d <= len; d += step) {
					if (len - (d - 1) < step / 2) break;
					if (!push(start + d - 1, String(d), false)) return null;
				}
			}
			firstOfYear = false;
		}
	}
	return out;
}

export interface InstantTick {
	t: number;
	label: string;
	major: boolean;
}

/** `ticks` between two instants: each tick at the first second of its local day. */
export function instantTicks(v: CalendarView, from: number, to: number, g: Granularity, limit = TICK_LIMIT): InstantTick[] | null {
	const list = ticks(v, dayOf(v.clock, from), dayOf(v.clock, to), g, limit);
	if (!list) return null;
	const out: InstantTick[] = [];
	for (const k of list) {
		const t = startOf(v.clock, k.day);
		if (t >= from && t <= to) out.push({ t, label: k.label, major: k.major });
	}
	return out;
}
