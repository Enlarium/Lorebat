// Time points as stored (docs/format/data-model/README.md, TimePoint), and their low and high instants (SI seconds).
import { BOUNDED, EXACT, FUTURE, INDETERMINATE, PAST, UNKNOWN } from "../kernels/timepoint/index.js";

export type TimePoint =
	| { state: "exact"; t: number }
	| { state: "indeterminate"; dir: "past" | "future" }
	| { state: "bounded"; start: TimePoint; end: TimePoint }
	| { state: "unknown" };

/** The earliest instant a point can be: an instant or a sentinel, NaN when unknown. */
export function low(p: TimePoint | undefined): number {
	switch (p?.state) {
		case "exact":
			return p.t;
		case "indeterminate":
			return p.dir === "past" ? PAST : FUTURE;
		case "bounded":
			return low(p.start);
		default:
			return NaN;
	}
}

/** The latest instant a point can be. */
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

/** An instant to sort by: the low instant, with unknown points last. */
export function sortDay(p: TimePoint | undefined): number {
	const d = low(p);
	return Number.isNaN(d) ? Infinity : d;
}
