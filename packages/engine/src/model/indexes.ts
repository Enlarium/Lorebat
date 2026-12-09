// The timeline's derived index of events, rebuilt once per revision.
import type { Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { high, low, type TimePoint } from "./points.js";
import type { Store } from "./store.js";

export interface TimelineIndex {
	/** Events by dense handle. */
	events: Entity[];
	handle: Map<Uuid, number>;
	/** Each event's extent, low(start) to high(end); NaN when either point is unknown. */
	lo: Float64Array;
	hi: Float64Array;
	/** 1 when both points are known, so the timeline can show the event. */
	displayable: Uint8Array;
	/** Displayable handles in drawing order: by lo, then longer first, then uuid. */
	byLo: Int32Array;
	/** Posting lists: the events each participant, place, tag and category matches. */
	participants: Map<Uuid, number[]>;
	places: Map<Uuid, number[]>;
	tags: Map<string, number[]>;
	categories: Map<string, number[]>;
}

function post<K>(map: Map<K, number[]>, key: K, h: number): void {
	const list = map.get(key);
	if (!list) map.set(key, [h]);
	else if (list[list.length - 1] !== h) list.push(h);
}

export function timelineIndex(store: Store): TimelineIndex {
	const hit = store.cache.get("timeline.index");
	if (hit && hit.revision === store.revision) return hit.value as TimelineIndex;

	const events = [...store.ofType("event")].sort((a, b) => (a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0));
	const n = events.length;
	const handle = new Map(events.map((e, i) => [e.uuid, i]));
	const lo = new Float64Array(n);
	const hi = new Float64Array(n);
	const displayable = new Uint8Array(n);
	const participants = new Map<Uuid, number[]>();
	const places = new Map<Uuid, number[]>();
	const tags = new Map<string, number[]>();
	const categories = new Map<string, number[]>();

	events.forEach((e, h) => {
		const start = e["start"] as TimePoint | undefined;
		const end = e["end"] as TimePoint | undefined;
		const l = Math.min(low(start), low(end));
		const r = Math.max(high(start), high(end));
		lo[h] = l;
		hi[h] = r;
		displayable[h] = Number.isNaN(l) || Number.isNaN(r) ? 0 : 1;
		for (const p of (e["participants"] as { entity: Uuid }[] | undefined) ?? []) post(participants, p.entity, h);
		if (typeof e["subject"] === "string") post(participants, e["subject"], h);
		for (const p of (e["places"] as Uuid[] | undefined) ?? []) post(places, p, h);
		for (const t of (e["tags"] as string[] | undefined) ?? []) post(tags, t, h);
		if (typeof e["category"] === "string") post(categories, e["category"], h);
	});
	// Relationships lend their participants to the events that bound them
	// (docs/design/timeline-system.md#relationships).
	for (const r of store.ofType("relationship")) {
		for (const side of ["start", "end"] as const) {
			const bound = r[side] as { event: Uuid } | null | undefined;
			const h = bound ? handle.get(bound.event) : undefined;
			if (h === undefined) continue;
			for (const p of (r["participants"] as { entity: Uuid }[] | undefined) ?? []) post(participants, p.entity, h);
		}
	}
	for (const map of [participants, places, tags, categories] as Map<unknown, number[]>[]) {
		for (const list of map.values()) list.sort((a, b) => a - b);
	}

	const order: number[] = [];
	for (let h = 0; h < n; h++) if (displayable[h]) order.push(h);
	// Handles follow uuid order, so the last key breaks ties by uuid.
	order.sort((a, b) => lo[a]! - lo[b]! || hi[b]! - hi[a]! || a - b);

	const index: TimelineIndex = { events, handle, lo, hi, displayable, byLo: Int32Array.from(order), participants, places, tags, categories };
	store.cache.set("timeline.index", { revision: store.revision, value: index });
	return index;
}
