// The place hierarchy: docs/design/timeline-system.md#place-hierarchy.
import type { Uuid } from "@lorebat/protocol";
import type { Store } from "./store.js";

/** place → the places directly inside it, cached per revision. */
function children(store: Store): Map<Uuid, Uuid[]> {
	const hit = store.cache.get("places.children");
	if (hit && hit.revision === store.revision) return hit.value as Map<Uuid, Uuid[]>;
	const map = new Map<Uuid, Uuid[]>();
	for (const p of store.ofType("place")) {
		for (const link of (p["parents"] as { place: Uuid }[] | undefined) ?? []) {
			const list = map.get(link.place) ?? [];
			list.push(p.uuid);
			map.set(link.place, list);
		}
	}
	store.cache.set("places.children", { revision: store.revision, value: map });
	return map;
}

/** A place and every place below it. Guards against loops, which checks report elsewhere. */
export function descendants(store: Store, root: Uuid): Set<Uuid> {
	const map = children(store);
	const out = new Set<Uuid>([root]);
	const queue = [root];
	while (queue.length > 0) {
		for (const c of map.get(queue.pop()!) ?? []) {
			if (!out.has(c)) {
				out.add(c);
				queue.push(c);
			}
		}
	}
	return out;
}
