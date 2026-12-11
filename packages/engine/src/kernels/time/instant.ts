// Instants: docs/format/data-model/time.md#timepoint. Every stored moment is a whole number of SI
// seconds since t = 0, a moment that means nothing in itself: no world's day or year is built in.
// Calendars only name instants (clock.ts); without one they show as a duration from t = 0
// (counter.ts).

/** Indeterminate past and future: every real instant sorts between them. ±(2⁵³ − 1). */
export const PAST = -Number.MAX_SAFE_INTEGER;
export const FUTURE = Number.MAX_SAFE_INTEGER;
/** The instants the engine can represent between the sentinels, about ±285 million years. */
export const MIN_T = PAST + 1;
export const MAX_T = FUTURE - 1;

/** SI seconds in the fixed units the counter and SI time differences use. */
export const MINUTE = 60;
export const HOUR = 3_600;
/** A standard day, 86 400 s: the counter's day, not any world's. */
export const STANDARD_DAY = 86_400;
/** A Julian year, 365.25 standard days. */
export const JULIAN_YEAR = 31_557_600;

/** True for a sentinel. */
export function isSentinel(t: number): boolean {
	return t <= PAST || t >= FUTURE;
}

/** An instant clamped into the representable range, sentinels kept. */
export function clampInstant(t: number): number {
	if (t <= PAST) return PAST;
	if (t >= FUTURE) return FUTURE;
	return Math.min(MAX_T, Math.max(MIN_T, t));
}
