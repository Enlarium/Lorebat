// Filter expressions over events: docs/format/data-model/world.md#filterexpr.
//
// An expression evaluates to a set of event handles (a byte per event). A place matches every
// place inside it at any depth; a participant matches the events it is a participant or the
// subject of, and the events bounding its relationships. A saved filter caught in a loop
// (`filter.cycle`) or naming no filter matches nothing.
import type { FilterExpr, Uuid } from "@lorebat/protocol";
import { nameOf } from "./names.js";
import { descendants } from "./places.js";
import { timelineIndex, type TimelineIndex } from "./indexes.js";
import type { Store } from "./store.js";

export type EventSet = Uint8Array;

interface SavedState {
	cyclic: Set<Uuid>;
	values: Map<Uuid, EventSet>;
}

function saved(store: Store): SavedState {
	const hit = store.cache.get("filter.saved");
	if (hit && hit.revision === store.revision) return hit.value as SavedState;
	const state: SavedState = { cyclic: cyclicFilters(store), values: new Map() };
	store.cache.set("filter.saved", { revision: store.revision, value: state });
	return state;
}

/** The saved filters in a loop: Tarjan's strongly connected components over `filter` leaves. */
function cyclicFilters(store: Store): Set<Uuid> {
	const edges = new Map<Uuid, Uuid[]>();
	for (const f of store.ofType("filter")) {
		const out: Uuid[] = [];
		walk(f["expr"] as FilterExpr | undefined, (id) => out.push(id));
		edges.set(f.uuid, out);
	}
	const index = new Map<Uuid, number>();
	const lowlink = new Map<Uuid, number>();
	const stack: Uuid[] = [];
	const on = new Set<Uuid>();
	const cyclic = new Set<Uuid>();
	let next = 0;
	const visit = (v: Uuid) => {
		index.set(v, next);
		lowlink.set(v, next++);
		stack.push(v);
		on.add(v);
		for (const w of edges.get(v) ?? []) {
			if (!edges.has(w)) continue;
			if (!index.has(w)) {
				visit(w);
				lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
			} else if (on.has(w)) {
				lowlink.set(v, Math.min(lowlink.get(v)!, index.get(w)!));
			}
		}
		if (lowlink.get(v) === index.get(v)) {
			const scc: Uuid[] = [];
			let w: Uuid;
			do {
				w = stack.pop()!;
				on.delete(w);
				scc.push(w);
			} while (w !== v);
			if (scc.length > 1 || (edges.get(v) ?? []).includes(v)) for (const s of scc) cyclic.add(s);
		}
	};
	for (const v of edges.keys()) if (!index.has(v)) visit(v);
	return cyclic;
}

function walk(e: FilterExpr | undefined, onFilter: (id: Uuid) => void): void {
	if (!e || typeof e !== "object") return;
	if ("and" in e) e.and.forEach((x) => walk(x, onFilter));
	else if ("or" in e) e.or.forEach((x) => walk(x, onFilter));
	else if ("not" in e) walk(e.not, onFilter);
	else if ("filter" in e) onFilter(e.filter);
}

/** The events matching `expr`; null matches every event. */
export function evaluateFilter(store: Store, expr: FilterExpr | null): EventSet {
	const index = timelineIndex(store);
	if (expr === null) return new Uint8Array(index.events.length).fill(1);
	return evaluate(store, index, saved(store), expr);
}

function fromList(n: number, ...lists: (number[] | undefined)[]): EventSet {
	const out = new Uint8Array(n);
	for (const list of lists) for (const h of list ?? []) out[h] = 1;
	return out;
}

function evaluate(store: Store, index: TimelineIndex, state: SavedState, e: FilterExpr): EventSet {
	const n = index.events.length;
	if ("and" in e) {
		const out = new Uint8Array(n).fill(1);
		for (const x of e.and) {
			const s = evaluate(store, index, state, x);
			for (let i = 0; i < n; i++) out[i]! &= s[i]!;
		}
		return out;
	}
	if ("or" in e) {
		const out = new Uint8Array(n);
		for (const x of e.or) {
			const s = evaluate(store, index, state, x);
			for (let i = 0; i < n; i++) out[i]! |= s[i]!;
		}
		return out;
	}
	if ("not" in e) {
		const s = evaluate(store, index, state, e.not);
		for (let i = 0; i < n; i++) s[i] = s[i] ? 0 : 1;
		return s;
	}
	if ("participant" in e) return fromList(n, index.participants.get(e.participant));
	if ("place" in e) return fromList(n, ...[...descendants(store, e.place)].map((p) => index.places.get(p)));
	if ("tag" in e) return fromList(n, index.tags.get(e.tag));
	if ("category" in e) return fromList(n, index.categories.get(e.category));
	// A saved filter.
	const id = e.filter;
	const cached = state.values.get(id);
	if (cached) return cached.slice();
	const f = store.get(id);
	let value: EventSet;
	if (f?.type !== "filter" || state.cyclic.has(id)) value = new Uint8Array(n);
	else value = evaluate(store, index, state, f["expr"] as FilterExpr);
	state.values.set(id, value);
	return value.slice();
}

/** A filter written out with names: & | ~, #tag, "category", and saved filters by name. */
export function describeFilter(store: Store, expr: FilterExpr | null): string {
	if (expr === null) return "All events";
	const go = (e: FilterExpr, nested: boolean): string => {
		const group = (parts: FilterExpr[], op: string) => {
			const s = parts.map((x) => go(x, true)).join(` ${op} `);
			return nested && parts.length > 1 ? `(${s})` : s;
		};
		if ("and" in e) return group(e.and, "&");
		if ("or" in e) return group(e.or, "|");
		if ("not" in e) return `~${go(e.not, true)}`;
		if ("participant" in e) return nameOf(store, e.participant);
		if ("place" in e) return nameOf(store, e.place);
		if ("tag" in e) return `#${e.tag}`;
		if ("category" in e) return `"${e.category}"`;
		return `‹${nameOf(store, e.filter)}›`;
	};
	return go(expr, false);
}

/** The number of events in a set. */
export function countSet(s: EventSet): number {
	let n = 0;
	for (const v of s) n += v;
	return n;
}
