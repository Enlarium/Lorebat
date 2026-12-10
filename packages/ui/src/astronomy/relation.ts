// How closely each orbit is related to the centred body, for drawing it fainter the farther off it
// is (docs/design/astronomy.md#display). Shared by the orrery and the 3D view.
//
// An orbit is a body's path around its parent. The centred body's own orbit is 1. Every other
// orbit is 2 plus how many steps through the tree its parent is from "home": the centred body or
// the body it orbits. So satellites and siblings are 2; grandchildren, nieces and the parent's own
// orbit are 3; and so on. A central body has no orbit of its own, so then everything moves up one
// and its satellites are 1.
import type { Uuid } from "@lorebat/protocol";

export interface RelatedBody {
	uuid: Uuid;
	given: { parent: Uuid | null };
}

/** Orbits past this are not drawn. */
export const MAX_RELATION = 6;

const FADE = [1, 0.6, 0.38, 0.25, 0.17, 0.12];

/** Opacity of an orbit of relation `r`: 1 for the closest, fainter each step out. */
export function fade(r: number): number {
	return FADE[Math.min(FADE.length, Math.max(1, r)) - 1]!;
}

/** Each orbiting body's relation, for those within MAX_RELATION; bodies without a parent have no orbit and no entry. */
export function relations(focus: Uuid, bodies: readonly RelatedBody[]): Map<Uuid, number> {
	const parentOf = new Map(bodies.map((b) => [b.uuid, b.given.parent]));
	/** A body and its ancestors, each with its distance up from the body. */
	const chain = (id: Uuid | null): Map<Uuid, number> => {
		const out = new Map<Uuid, number>();
		for (let n = 0; id !== null && id !== undefined && !out.has(id); n++) {
			out.set(id, n);
			id = parentOf.get(id) ?? null;
		}
		return out;
	};
	/** Steps through the tree between a chain's body and `id`, or Infinity when they share no ancestor. */
	const distance = (from: Map<Uuid, number>, id: Uuid): number => {
		let up = 0;
		const seen = new Set<Uuid>();
		for (let cur: Uuid | null = id; cur !== null && !seen.has(cur); cur = parentOf.get(cur) ?? null, up++) {
			seen.add(cur);
			const d = from.get(cur);
			if (d !== undefined) return d + up;
		}
		return Infinity;
	};
	const parent = parentOf.get(focus) ?? null;
	const fromFocus = chain(focus);
	const fromParent = parent !== null ? chain(parent) : null;
	const shift = parent === null ? -1 : 0;
	const out = new Map<Uuid, number>();
	for (const b of bodies) {
		const c = b.given.parent;
		if (c === null) continue;
		const r = b.uuid === focus ? 1 : 2 + Math.min(distance(fromFocus, c), fromParent ? distance(fromParent, c) : Infinity) + shift;
		if (r <= MAX_RELATION) out.set(b.uuid, r);
	}
	return out;
}
