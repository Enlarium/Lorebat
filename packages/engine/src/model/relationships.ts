// Whether a relationship holds on a day: docs/requirements/relationships.md#at-a-date.
//
// One evaluator, shared by the family tree and (later) the wiki panels. Each bound names an event
// and which point of it is the edge; a point is a span of possible instants, so a day can be
// before it, after it, or inside it (maybe).
import type { Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import type { Store } from "./store.js";
import { high, low, type TimePoint } from "./points.js";

export type Holds = "yes" | "no" | "maybe";

export interface Bound {
	event: Uuid;
	point: "start" | "end";
}

export interface Evaluation {
	/** Yes, no or maybe at the day. A relationship that has ended is `no` with `ended` set. */
	holds: Holds;
	/** Set once the relationship has ended or may have: its effective end passed (or is passing). */
	ended?: { by: "event" | "death"; event?: Uuid; maybe: boolean };
	/** The relationship has no start bound, or its start has no known time: it is not placed in time. */
	unplaced?: boolean;
}

/** The span of instants a bound may fall at, or null when its event has no time to compare. */
function boundSpan(store: Store, bound: Bound | null | undefined): { lo: number; hi: number } | null {
	if (!bound) return null;
	const event = store.get(bound.event);
	if (!event) return null;
	const p = event[bound.point] as TimePoint | undefined;
	const lo = low(p);
	if (Number.isNaN(lo)) return null;
	return { lo, hi: high(p) };
}

/** The earliest instants a person may die at (the death event's start), or null. */
export function deathSpan(store: Store, person: Entity | undefined): { lo: number; hi: number; event: Uuid } | null {
	const id = person?.["death"];
	if (typeof id !== "string") return null;
	const span = boundSpan(store, { event: id, point: "start" });
	return span && { ...span, event: id };
}

/** The span a person's birth may fall at, or null when unknown. */
export function birthSpan(store: Store, person: Entity | undefined): { lo: number; hi: number } | null {
	const id = person?.["birth"];
	return typeof id === "string" ? boundSpan(store, { event: id, point: "start" }) : null;
}

export function endsOnDeath(r: Entity): boolean {
	switch (r["kind"]) {
		case "parent":
			return false;
		case "general":
			return r["endsOnDeath"] === true;
		default:
			return true;
	}
}

export function evaluate(store: Store, r: Entity, day: number): Evaluation {
	const start = boundSpan(store, r["start"] as Bound | null);
	if (!start) return { holds: "no", unplaced: true };
	if (start.lo > day) return { holds: "no" };
	const maybe = start.hi > day;

	// The effective end is the earliest of the end bound and, if the kind ends on death, the
	// participants' deaths. Compare by the latest instant each can fall at.
	const end = r["end"] as Bound | null;
	let ending: { lo: number; hi: number; by: "event" | "death"; event?: Uuid } | null = null;
	const eventEnd = boundSpan(store, end);
	if (eventEnd) ending = { ...eventEnd, by: "event", event: end!.event };
	if (endsOnDeath(r)) {
		for (const p of (r["participants"] as { entity: Uuid }[] | undefined) ?? []) {
			const d = deathSpan(store, store.get(p.entity));
			if (d && (!ending || d.hi < ending.hi)) ending = { lo: d.lo, hi: d.hi, by: "death", event: d.event };
		}
	}
	if (ending && ending.lo <= day) {
		const passed = ending.hi <= day;
		const ended = { by: ending.by, ...(ending.event ? { event: ending.event } : {}), maybe: !passed };
		if (passed) return { holds: "no", ended };
		return { holds: "maybe", ended };
	}
	// An end bound whose event has no time is no information: the relationship is ongoing.
	return { holds: maybe ? "maybe" : "yes" };
}
