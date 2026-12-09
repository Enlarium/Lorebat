// Time points as numbers: docs/design/engine-boundary.md#kernel-conventions.
// A point packs as (kind, lo, hi); indeterminate values are the sentinels.
export const PAST = -2147483648;
export const FUTURE = 2147483647;

export const EXACT = 0;
export const INDETERMINATE = 1;
export const BOUNDED = 2;
export const UNKNOWN = 3;

/** True for a sentinel. */
export function isSentinel(day: number): boolean {
	return day <= PAST || day >= FUTURE;
}

/** The middle day of a bounded point with real ends, else NaN. */
export function middle(lo: number, hi: number): number {
	return isSentinel(lo) || isSentinel(hi) ? NaN : Math.floor((lo + hi) / 2);
}
