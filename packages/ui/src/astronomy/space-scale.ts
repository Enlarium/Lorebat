// The 3D view's mapping from metres to scene units, around the focus body
// (docs/design/astronomy.md#display). The orrery's scale applied in three dimensions, to scale
// from the focus. Pure, so it is tested without a DOM.
import { radial, type OrreryScale } from "./scale.js";

export type V3 = [number, number, number];

/** Scene units from the focus to the farthest thing shown. */
export const SCENE_RADIUS = 100;

/** A scale for distances up to `farthest`, m, from the focus. */
export function fitSpace(farthest: number): OrreryScale {
	return { extent: farthest > 0 ? farthest : 1, radius: SCENE_RADIUS };
}

/** A point, m, relative to the focus, in scene units. */
export function toScene(s: OrreryScale, p: V3): V3 {
	const k = radial(s, 1);
	return [p[0] * k, p[1] * k, p[2] * k];
}

/** A length, m, in scene units. */
export function sizeAt(s: OrreryScale, length: number): number {
	return radial(s, length);
}
