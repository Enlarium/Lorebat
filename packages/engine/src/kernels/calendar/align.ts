// Alignment of mean calendars to their cycles: docs/format/calendars/dates.md#year-structure (Alignment).
//
// A cycle's instants are epoch + j × length, all in billionths of a day counted from day 0.
import { ceilDiv, floorDiv } from "./nano.js";
import { LUNISOLAR, NANO, NEAREST, ON_OR_AFTER, type CalendarKind, type YearStartRule } from "./spec.js";

export interface Cycle {
	/** The reference instant, in billionths of a day from day 0. */
	epoch: bigint;
	length: bigint;
}

/** A cycle from its stored fields. */
export function cycleOf(epochDay: number, epochNano: number, lengthNano: number): Cycle {
	return { epoch: BigInt(epochDay) * NANO + BigInt(epochNano), length: BigInt(lengthNano) };
}

/** The phase of the instant of `c` that falls on `day`, or null if none does. */
export function phaseOn(c: Cycle, day: number): bigint | null {
	const start = BigInt(day) * NANO;
	const t = c.epoch + ceilDiv(start - c.epoch, c.length) * c.length;
	return t < start + NANO ? t - start : null;
}

/** δ = tₛ − t₀ for the solar instant tₛ that lunation t₀ needs under `rule`, or null if there is none. */
export function solarOffset(t0: bigint, sun: Cycle, moon: bigint, rule: YearStartRule): bigint | null {
	let ts: bigint;
	if (rule === ON_OR_AFTER) {
		// Within (t₀ − M, t₀].
		ts = sun.epoch + floorDiv(t0 - sun.epoch, sun.length) * sun.length;
		if (ts <= t0 - moon) return null;
	} else if (rule === NEAREST) {
		// Within [t₀ − M/2, t₀ + M/2), in doubled units to stay exact.
		ts = sun.epoch + ceilDiv(2n * (t0 - sun.epoch) - moon, 2n * sun.length) * sun.length;
		if (2n * ts >= 2n * t0 + moon) return null;
	} else {
		// Within [t₀, t₀ + M).
		ts = sun.epoch + ceilDiv(t0 - sun.epoch, sun.length) * sun.length;
		if (ts >= t0 + moon) return null;
	}
	return ts - t0;
}

export interface Alignment {
	epochDay: number;
	phaseNano: bigint;
	deltaNano: bigint;
}

/**
 * φ and δ for a calendar aligned to its cycles with this epochDay, or null if the day doesn't
 * qualify. The governing cycle is the lunar one for lunar and lunisolar calendars.
 */
export function alignOn(kind: CalendarKind, governing: Cycle, sun: Cycle | null, rule: YearStartRule, epochDay: number): Alignment | null {
	const phase = phaseOn(governing, epochDay);
	if (phase === null) return null;
	if (kind !== LUNISOLAR) return { epochDay, phaseNano: phase, deltaNano: 0n };
	if (!sun) return null;
	const delta = solarOffset(BigInt(epochDay) * NANO + phase, sun, governing.length, rule);
	return delta === null ? null : { epochDay, phaseNano: phase, deltaNano: delta };
}

/** The editor's snap: the first day on or after `asked` that qualifies, or null if none is found. */
export function snapEpoch(kind: CalendarKind, governing: Cycle, sun: Cycle | null, rule: YearStartRule, asked: number, limit = 100_000): Alignment | null {
	const start = BigInt(asked) * NANO;
	let t = governing.epoch + ceilDiv(start - governing.epoch, governing.length) * governing.length;
	for (let i = 0; i < limit; i++, t += governing.length) {
		const day = Number(floorDiv(t, NANO));
		const a = alignOn(kind, governing, sun, rule, day);
		if (a) return a;
	}
	return null;
}
