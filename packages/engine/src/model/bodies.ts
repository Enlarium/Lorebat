// Astronomical bodies: docs/astronomy/solving.md.
//
// Bodies store only their given values; children and everything physical are derived here, per
// revision. ("Body" also names an article's Markdown elsewhere in the engine; this module is only
// about astronomical bodies.)
import type { BodyDraft, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { solve, type BodyRecord, type Solution } from "../kernels/orbits/index.js";
import type { Store } from "./store.js";

/** The given fields of a stored body. */
export function bodyDraftOf(e: Entity): BodyDraft {
	const fields: Record<string, unknown> = { ...e };
	for (const k of ["uuid", "type", "version", "article"]) delete fields[k];
	return fields as unknown as BodyDraft;
}

/** The records the orbits kernel solves, from stored body entities. */
export function bodyRecords(entities: Iterable<Entity>): BodyRecord[] {
	const out: BodyRecord[] = [];
	for (const e of entities) if (e.type === "body") out.push({ uuid: e.uuid, ...bodyDraftOf(e) });
	return out;
}

/** Every body solved. Times are SI seconds: no world's day enters the physics. */
export function solveSky(records: readonly BodyRecord[]): Solution {
	return solve(records);
}

/**
 * Every body solved, cached while the bodies are the same objects: commands read it
 * mid-transaction, before the revision moves.
 */
export function astronomy(store: Store): Solution {
	const bodies = [...store.ofType("body")];
	const hit = store.cache.get("astronomy.solution")?.value as { bodies: Entity[]; value: Solution } | undefined;
	if (hit && hit.bodies.length === bodies.length && hit.bodies.every((b, i) => b === bodies[i])) return hit.value;
	const value = solveSky(bodyRecords(bodies));
	store.cache.set("astronomy.solution", { revision: store.revision, value: { bodies, value } });
	return value;
}

/** body → the bodies whose parent it is, from the stored parents (loops included). */
export function childrenOf(store: Store, id: Uuid): Uuid[] {
	return [...store.ofType("body")].filter((b) => b["parent"] === id).map((b) => b.uuid);
}

/** A body and everything orbiting it, at any depth. Guards against loops. */
export function subtree(store: Store, root: Uuid): Uuid[] {
	const out = [root];
	const seen = new Set(out);
	for (let i = 0; i < out.length; i++) {
		for (const c of childrenOf(store, out[i]!)) {
			if (!seen.has(c)) {
				seen.add(c);
				out.push(c);
			}
		}
	}
	return out;
}

/** Whether `ancestor` is `id` or one of its parents, following stored parents. */
export function isAncestor(store: Store, ancestor: Uuid, id: Uuid): boolean {
	const seen = new Set<Uuid>();
	let at: Uuid | null = id;
	while (at !== null && !seen.has(at)) {
		if (at === ancestor) return true;
		seen.add(at);
		const e: Entity | undefined = store.get(at);
		at = e?.type === "body" ? ((e["parent"] as Uuid | null) ?? null) : null;
	}
	return false;
}
