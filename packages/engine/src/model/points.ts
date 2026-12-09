// Time points as stored (docs/format/data-model.md, TimePoint), and their low and high days.
import { BOUNDED, EXACT, FUTURE, INDETERMINATE, PAST, UNKNOWN } from "../kernels/timepoint/index.js";

export type TimePoint =
	| { state: "exact"; day: number }
	| { state: "indeterminate"; dir: "past" | "future" }
	| { state: "bounded"; start: TimePoint; end: TimePoint }
	| { state: "unknown" };

/** The earliest day a point can be: a day or a sentinel, NaN when unknown. */
export function low(p: TimePoint | undefined): number {
	switch (p?.state) {
		case "exact":
			return p.day;
		case "indeterminate":
			return p.dir === "past" ? PAST : FUTURE;
		case "bounded":
			return low(p.start);
		default:
			return NaN;
	}
}

/** The latest day a point can be. */
export function high(p: TimePoint | undefined): number {
	return p?.state === "bounded" ? high(p.end) : low(p);
}

export function kindOf(p: TimePoint | undefined): number {
	switch (p?.state) {
		case "exact":
			return EXACT;
		case "indeterminate":
			return INDETERMINATE;
		case "bounded":
			return BOUNDED;
		default:
			return UNKNOWN;
	}
}

/** A day to sort by: the low day, with unknown points last. */
export function sortDay(p: TimePoint | undefined): number {
	const d = low(p);
	return Number.isNaN(d) ? Infinity : d;
}
