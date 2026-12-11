// The orrery's mapping from metres to pixels, to scale from the centre. Pure, so it is tested
// without a DOM.

export interface OrreryScale {
	/** The largest distance shown, m, drawn at `radius` px. */
	extent: number;
	radius: number;
}

/** A scale that fits distances up to `farthest` into `radius` px. */
export function fitScale(farthest: number, radius: number): OrreryScale {
	const extent = farthest > 0 ? farthest * 1.08 : 1;
	return { extent, radius };
}

/** Pixels from the centre for a distance. */
export function radial(s: OrreryScale, r: number): number {
	return r <= 0 ? 0 : (r / s.extent) * s.radius;
}

/** A point, m, relative to the centre, to pixels relative to the centre (y down). */
export function project(s: OrreryScale, x: number, y: number): [number, number] {
	return [radial(s, 1) * x, -radial(s, 1) * y];
}
