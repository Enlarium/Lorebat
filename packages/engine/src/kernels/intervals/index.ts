// Interval layout in instants (SI seconds): clustering of dense markers and sub-columns for overlaps.
// docs/design/engine-boundary.md#catalog (layout work done in instants lives in the engine).
//
// Inputs are items sorted by lo, as parallel arrays. Instants may be the ±(2⁵³ − 1) sentinels;
// arithmetic is in doubles, and the sentinels are never added to.
import { isSentinel } from "../timepoint/index.js";

/** First index of `pairs` (flat, sorted, merged [a, b] ranges) whose b is at least `day`. */
function firstEndingAtOrAfter(pairs: Float64Array, day: number): number {
	let lo = 0;
	let hi = pairs.length / 2;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (pairs[mid * 2 + 1]! < day) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

/** True when [lo, hi] meets one of the ranges. */
export function intersects(pairs: Float64Array, lo: number, hi: number): boolean {
	const i = firstEndingAtOrAfter(pairs, lo);
	return i < pairs.length / 2 && pairs[i * 2]! <= hi;
}

/** Sorts and merges [a, b] ranges, dropping malformed ones. */
export function mergeRanges(ranges: readonly (readonly [number, number])[]): Float64Array {
	const sorted = ranges.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && a <= b).sort((x, y) => x[0] - y[0]);
	const out: number[] = [];
	for (const [a, b] of sorted) {
		if (out.length > 0 && a <= out[out.length - 1]! + 1) out[out.length - 1] = Math.max(out[out.length - 1]!, b);
		else out.push(a, b);
	}
	return Float64Array.from(out);
}

/**
 * Groups point-like items closer than `resolution` seconds. An item is point-like when both ends are
 * real instants and it spans fewer than `resolution` seconds. Items touching an expanded range are never
 * grouped, and a chain breaks across one. Writes each item's cluster id to `groupOut`, or -1, and
 * returns the number of clusters (groups of at least `minSize`).
 */
export function clusterPoints(lo: Float64Array, hi: Float64Array, n: number, resolution: number, minSize: number, expanded: Float64Array, groupOut: Int32Array): number {
	groupOut.fill(-1, 0, n);
	const members: number[] = [];
	let gHi = -Infinity;
	let clusters = 0;
	const flush = () => {
		if (members.length >= minSize) {
			for (const m of members) groupOut[m] = clusters;
			clusters++;
		}
		members.length = 0;
	};
	for (let i = 0; i < n; i++) {
		const l = lo[i]!;
		const h = hi[i]!;
		if (isSentinel(l) || isSentinel(h) || h - l >= resolution || intersects(expanded, l, h)) continue;
		if (members.length > 0 && (l - gHi >= resolution || intersects(expanded, gHi + 1, l - 1))) flush();
		if (members.length === 0) gHi = h;
		members.push(i);
		gHi = Math.max(gHi, h);
	}
	flush();
	return clusters;
}

/**
 * Assigns sub-columns: each unit takes the lowest column whose last unit ended before it starts.
 * A unit occupies [lo, max(hi, lo + pad − 1)], so markers closer than `pad` seconds never share a
 * column. Units must be sorted by lo. Returns the number of columns.
 */
export function packColumns(lo: Float64Array, hi: Float64Array, n: number, pad: number, columnOut: Int32Array): number {
	const ends: number[] = [];
	for (let i = 0; i < n; i++) {
		const l = lo[i]!;
		const end = Math.max(hi[i]!, l + pad - 1);
		let c = 0;
		while (c < ends.length && ends[c]! >= l) c++;
		ends[c] = end;
		columnOut[i] = c;
	}
	return ends.length;
}
