// Year structure in closed form, for any year: docs/format/calendars/dates.md#year-structure.
//
// compile.ts tabulates these for the years a calendar must compute. They also serve years
// outside the table, which only calendar edits need.
import { countMatches, floorDiv, ceilDiv, mod } from "./nano.js";
import { F_INTERCALARY, F_LEAP, LUNAR, LUNISOLAR, NANO, NEAREST, ON_OR_AFTER, SOLAR, type CalendarSpec } from "./spec.js";

function baseSum(s: CalendarSpec): number {
	let sum = 0;
	for (const b of s.monthBase) sum += b;
	return sum;
}

/** The first day of lunation k, counted from epochYear's first month. */
function lunation(s: CalendarSpec, k: bigint): number {
	return s.epochDay + Number(floorDiv(k * s.lunarNano + s.phaseNano, NANO));
}

/** Lunisolar: the lunation that starts year y. */
function lunisolarK(s: CalendarSpec, y: number): bigint {
	const x = BigInt(y - s.epochYear) * s.solarNano + s.deltaNano;
	const m = s.lunarNano;
	if (s.yearStartRule === ON_OR_AFTER) return ceilDiv(x, m);
	if (s.yearStartRule === NEAREST) return floorDiv(2n * x + m, 2n * m);
	return floorDiv(x, m);
}

/** The first day of year y. Returned as a float: it may lie outside the int32 days. */
export function yearStartAt(s: CalendarSpec, y: number): number {
	const d = y - s.epochYear;
	if (!s.mean) {
		let day = s.epochDay + d * baseSum(s);
		for (let i = 0; i < s.rules.length; i += 4) {
			day += s.rules[i + 3]! * countMatches(s.rules[i]!, s.rules[i + 1]!, s.epochYear, y);
		}
		return day;
	}
	switch (s.kind) {
		case SOLAR:
			return s.epochDay + Number(floorDiv(BigInt(d) * s.solarNano + s.phaseNano, NANO));
		case LUNAR:
			return lunation(s, BigInt(d) * BigInt(s.monthBase.length));
		default:
			return lunation(s, lunisolarK(s, y));
	}
}

/** Writes the length of every month of year y into `out` (one entry per month). */
export function monthLengthsAt(s: CalendarSpec, y: number, out: Int32Array): void {
	const n = s.monthBase.length;
	if (!s.mean) {
		for (let m = 0; m < n; m++) out[m] = s.monthBase[m]!;
		for (let i = 0; i < s.rules.length; i += 4) {
			if (mod(y - s.rules[i + 1]!, s.rules[i]!) === 0) out[s.rules[i + 2]!]! += s.rules[i + 3]!;
		}
		return;
	}
	if (s.kind === SOLAR) {
		for (let m = 0; m < n; m++) out[m] = s.monthBase[m]!;
		out[s.leapMonth]! += yearStartAt(s, y + 1) - yearStartAt(s, y) - baseSum(s);
		return;
	}
	if (s.kind === LUNAR) {
		const k0 = BigInt(y - s.epochYear) * BigInt(n);
		let prev = lunation(s, k0);
		for (let m = 0; m < n; m++) {
			const next = lunation(s, k0 + BigInt(m + 1));
			out[m] = next - prev;
			prev = next;
		}
		return;
	}
	// Lunisolar: one lunation per present month; the leap month is present in long years.
	const k0 = lunisolarK(s, y);
	const present = lunisolarK(s, y + 1) - k0 === BigInt(n);
	let k = k0;
	let prev = lunation(s, k);
	for (let m = 0; m < n; m++) {
		if (s.monthFlags[m]! & F_LEAP && !present) {
			out[m] = 0;
			continue;
		}
		k++;
		const next = lunation(s, k);
		out[m] = next - prev;
		prev = next;
	}
}

/** R(y): the regular months present in a year, given its month lengths. */
export function regularPresent(s: CalendarSpec, lengths: Int32Array): number {
	let r = 0;
	for (let m = 0; m < s.monthBase.length; m++) if (!(s.monthFlags[m]! & F_INTERCALARY) && lengths[m]! > 0) r++;
	return r;
}

function gcd(a: number, b: number): number {
	while (b) [a, b] = [b, a % b];
	return a;
}

const MAX_PERIOD = 100_000;

/** Σ R(y) for y in [a, b): month-sequence months from the start of a to the start of b. Negative when b < a. */
export function monthsBetween(s: CalendarSpec, a: number, b: number): number {
	if (b < a) return -monthsBetween(s, b, a);
	if (a === b) return 0;
	const n = s.monthBase.length;
	if (s.mean && s.kind === LUNAR) return (b - a) * n;
	if (s.mean && s.kind === LUNISOLAR) return Number(lunisolarK(s, b) - lunisolarK(s, a));
	if (s.mean && s.kind === SOLAR) {
		// Every month but the leap month has a fixed length; the leap month is present
		// whenever it has days, which with a positive base is always.
		let fixed = 0;
		for (let m = 0; m < n; m++) {
			if (m === s.leapMonth || s.monthFlags[m]! & F_INTERCALARY) continue;
			if (s.monthBase[m]! > 0) fixed++;
		}
		let total = fixed * (b - a);
		if (!(s.monthFlags[s.leapMonth]! & F_INTERCALARY)) {
			const sum = baseSum(s);
			const floorY = Number(s.solarNano / NANO);
			if (s.monthBase[s.leapMonth]! > 0 || sum < floorY) total += b - a;
			else total += yearStartAt(s, b) - yearStartAt(s, a) - (b - a) * floorY; // the long years
		}
		return total;
	}
	// Rules: periodic with the lcm of the rules' periods.
	let period = 1;
	for (let i = 0; i < s.rules.length && period <= MAX_PERIOD; i += 4) period = (period / gcd(period, s.rules[i]!)) * s.rules[i]!;
	const lengths = new Int32Array(n);
	const sumOver = (from: number, to: number) => {
		let t = 0;
		for (let y = from; y < to; y++) {
			monthLengthsAt(s, y, lengths);
			t += regularPresent(s, lengths);
		}
		return t;
	};
	if (period > MAX_PERIOD || b - a <= period) return sumOver(a, b);
	const cycles = Math.floor((b - a) / period);
	return cycles * sumOver(a, a + period) + sumOver(a + cycles * period, b);
}

/** A calendar's mean year in days, for estimating. */
export function meanYear(s: CalendarSpec): number {
	if (s.mean) return s.kind === LUNAR ? (Number(s.lunarNano) / 1e9) * s.monthBase.length : Number(s.solarNano) / 1e9;
	let y = baseSum(s);
	for (let i = 0; i < s.rules.length; i += 4) y += s.rules[i + 3]! / s.rules[i]!;
	return y;
}
