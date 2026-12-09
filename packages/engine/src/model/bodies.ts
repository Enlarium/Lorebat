// Astronomical bodies: docs/design/astronomy.md.
//
// Bodies store only their given values; children and everything physical are derived here, per
// revision. ("Body" also names an article's Markdown elsewhere in the engine; this module is only
// about astronomical bodies.)
import type { BodyDraft, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { solve, type BodyRecord, type Solution } from "../kernels/orbits/index.js";
import { timelineOf } from "./calendars.js";
import type { Store } from "./store.js";

/** A day when no home world sets it: 24 hours. */
export const DAY_MS = 86_400_000;

/** The given fields of a stored body. */
export function bodyDraftOf(e: Entity): BodyDraft {
	const fields: Record<string, unknown> = { ...e };
	for (const k of ["uuid", "type", "version", "article"]) delete fields[k];
	return fields as unknown as BodyDraft;
}

/** The timeline's home world, if it names one. */
export function homeOf(store: Store): Uuid | null {
	return (timelineOf(store)?.["home"] as Uuid | undefined) ?? null;
}

/** The records the orbits kernel solves, from stored body entities. */
export function bodyRecords(entities: Iterable<Entity>): BodyRecord[] {
	const out: BodyRecord[] = [];
	for (const e of entities) if (e.type === "body") out.push({ uuid: e.uuid, ...bodyDraftOf(e) });
	return out;
}

/**
 * Every body solved, with the day the timeline counts: the home world's mean solar day, or 24
 * hours without a home world or when its solar day can't be computed. A home world whose day
 * depends on the length of a local day (a spin or orbit given in local days) gets a warning and
 * the 24-hour day, unless the two agree.
 */
export function solveSky(records: readonly BodyRecord[], home: Uuid | null): Solution {
	const first = solve(records, DAY_MS);
	if (home === null) return first;
	const day = first.bodies.get(home)?.derived.solarDay ?? null;
	const homeWarning = (s: Solution, message: string): Solution => {
		const b = s.bodies.get(home);
		b?.warnings.push({ code: "homeDay", message, subjects: [home] });
		return s;
	};
	const name = records.find((r) => r.uuid === home)?.name ?? "The home world";
	if (day === null || !(day > 0)) return homeWarning(first, `${name}'s solar day can't be computed, so a day of the timeline lasts 24 hours.`);
	const ms = day * 1000;
	if (ms === DAY_MS) return first;
	const second = solve(records, ms);
	const again = second.bodies.get(home)?.derived.solarDay ?? null;
	if (again === null || Math.abs(again * 1000 - ms) > ms * 1e-12) {
		return homeWarning(first, `${name}'s solar day depends on the length of a day of the timeline, which it sets; give its spin and orbit in other units. A day lasts 24 hours until then.`);
	}
	return second;
}

/** The day length the timeline counts, ms. */
export function dayLengthOf(store: Store): number {
	return astronomy(store).dayLengthMs;
}

/**
 * Every body solved, cached while the bodies and home world are the same objects: commands read
 * it mid-transaction, before the revision moves.
 */
export function astronomy(store: Store): Solution {
	const bodies = [...store.ofType("body")];
	const home = homeOf(store);
	const hit = store.cache.get("astronomy.solution")?.value as { bodies: Entity[]; home: Uuid | null; value: Solution } | undefined;
	if (hit && hit.home === home && hit.bodies.length === bodies.length && hit.bodies.every((b, i) => b === bodies[i])) return hit.value;
	const value = solveSky(bodyRecords(bodies), home);
	store.cache.set("astronomy.solution", { revision: store.revision, value: { bodies, home, value } });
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
