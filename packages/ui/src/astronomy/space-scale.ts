// The 3D view's mapping from metres to scene units, around the focus body
// (docs/design/astronomy.md#display). The orrery's radial scale applied in three dimensions: a
// point keeps its direction from the focus and only its distance is mapped, so every body stays
// where it is seen from the focus. Pure, so it is tested without a DOM.
import { radial, type OrreryScale, type ScaleKind } from "./scale.js";

export type V3 = [number, number, number];

/** Scene units from the focus to the farthest thing shown. */
export const SCENE_RADIUS = 100;

/** A scale for distances from `nearest` to `farthest`, m, from the focus. */
export function fitSpace(kind: ScaleKind, nearest: number, farthest: number): OrreryScale {
	const extent = farthest > 0 ? farthest : 1;
	const inner = nearest > 0 && nearest < extent ? nearest : extent / 100;
	return { kind, extent, inner, radius: SCENE_RADIUS };
}

/** A point, m, relative to the focus, in scene units. */
export function toScene(s: OrreryScale, p: V3): V3 {
	const r = Math.hypot(p[0], p[1], p[2]);
	if (r === 0) return [0, 0, 0];
	const k = radial(s, r) / r;
	return [p[0] * k, p[1] * k, p[2] * k];
}

/** A length, m, at distance `at` from the focus, in scene units: the local stretch of the mapping. */
export function sizeAt(s: OrreryScale, at: number, length: number): number {
	if (s.kind === "linear") return (length / s.extent) * s.radius;
	// d(radial)/dr, so a body near the focus is drawn as large as its surroundings are.
	const r0 = s.inner / 4;
	return (length / (r0 + Math.max(0, at)) / Math.log1p(s.extent / r0)) * s.radius;
}
