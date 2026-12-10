// Time points as numbers: docs/design/engine-boundary.md#kernel-conventions.
// A point packs as (kind, lo, hi) in instants (SI seconds); indeterminate values are the sentinels.
import { isSentinel } from "../time/instant.js";

export { PAST, FUTURE, isSentinel } from "../time/instant.js";

export const EXACT = 0;
export const INDETERMINATE = 1;
export const BOUNDED = 2;
export const UNKNOWN = 3;

/** The middle instant of a bounded point with real ends, else NaN. */
export function middle(lo: number, hi: number): number {
	return isSentinel(lo) || isSentinel(hi) ? NaN : Math.floor(lo / 2 + hi / 2);
}
