// A calendar's clock: docs/format/calendars.md#timeline-and-calendars.
//
// A calendar counts days of its own world: day 0 begins at its `epoch` instant and every day lasts
// `dayNs` nanoseconds, the mean solar day of the body it follows, rounded to a whole nanosecond so
// that conversions are exact. The calendar kernel works on these local day numbers; this module
// turns instants into them and back. Exact arithmetic is in bigint, with a plain-number path when
// the day is a whole number of seconds.
import { FUTURE, PAST } from "./instant.js";

export interface Clock {
	/** The instant local day 0 begins, s. */
	epoch: number;
	/** The day's length, ns: an integer of at least 1e9. */
	dayNs: number;
}

/** The local day numbers the calendar kernel can represent, and its sentinels (−2³¹, 2³¹ − 1). */
export const PAST_DAY = -2147483648;
export const FUTURE_DAY = 2147483647;
export const MIN_DAY = -2147483647;
export const MAX_DAY = 2147483646;

const NS = 1_000_000_000n;

function floorDiv(a: bigint, b: bigint): bigint {
	const q = a / b;
	return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}

function clampDay(d: number): number {
	return Math.min(MAX_DAY, Math.max(MIN_DAY, d));
}

/** The day length in seconds, as a double (display and scale only). */
export function daySeconds(c: Clock): number {
	return c.dayNs / 1e9;
}

/**
 * The local day `t` falls in, clamped into the days the kernel represents; the day sentinels for
 * the instant sentinels.
 */
export function dayOf(c: Clock, t: number): number {
	if (t <= PAST) return PAST_DAY;
	if (t >= FUTURE) return FUTURE_DAY;
	const whole = t - c.epoch;
	if (c.dayNs % 1e9 === 0 && Math.abs(whole) <= Number.MAX_SAFE_INTEGER) return clampDay(Math.floor(whole / (c.dayNs / 1e9)));
	const ns = BigInt(Math.floor(t)) * NS - BigInt(c.epoch) * NS + BigInt(Math.round((t - Math.floor(t)) * 1e9));
	const d = floorDiv(ns, BigInt(c.dayNs));
	return d < BigInt(MIN_DAY) ? MIN_DAY : d > BigInt(MAX_DAY) ? MAX_DAY : Number(d);
}

/** The share of its local day that has passed at `t`, from 0 up to (not including) 1. */
export function timeOfDay(c: Clock, t: number): number {
	if (t <= PAST || t >= FUTURE) return 0;
	const f = (t - c.epoch - (dayOf(c, t) * c.dayNs) / 1e9) / daySeconds(c);
	return Number.isFinite(f) ? Math.min(Math.max(f, 0), 1 - 1e-12) : 0;
}

/**
 * The first whole second of local day `day`: the instant a date entered in the calendar stands
 * for. The instant sentinels for the day sentinels.
 */
export function startOf(c: Clock, day: number): number {
	if (day <= PAST_DAY) return PAST;
	if (day >= FUTURE_DAY) return FUTURE;
	if (c.dayNs % 1e9 === 0) {
		const t = c.epoch + day * (c.dayNs / 1e9);
		if (Number.isSafeInteger(t)) return t;
	}
	// ceil(epoch + day × dayNs / 1e9), exactly.
	const ns = BigInt(day) * BigInt(c.dayNs);
	const s = -floorDiv(-ns, NS);
	const t = Number(BigInt(c.epoch) + s);
	return Math.min(FUTURE - 1, Math.max(PAST + 1, t));
}

/** The instant `fraction` of the way through local day `day`, rounded down to a whole second, never before the day's start. */
export function instantIn(c: Clock, day: number, fraction: number): number {
	const start = startOf(c, day);
	if (start <= PAST || start >= FUTURE) return start;
	const exact = c.epoch + (day * c.dayNs) / 1e9 + fraction * daySeconds(c);
	return Math.max(start, Math.min(startOf(c, day + 1) - 1, Math.floor(exact + 1e-6)));
}

/** A day length in seconds as the clock stores it, or null when it can't be one (under a second, or too long). */
export function dayNsOf(seconds: number): number | null {
	const ns = Math.round(seconds * 1e9);
	return Number.isSafeInteger(ns) && ns >= 1e9 ? ns : null;
}
