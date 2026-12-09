// The orrery's mapping from metres to pixels: linear, or logarithmic in distance from the centre
// so inner and outer orbits both show. Pure, so it is tested without a DOM.

export type ScaleKind = "linear" | "log";

export interface OrreryScale {
	kind: ScaleKind;
	/** The largest distance shown, m, drawn at `radius` px. */
	extent: number;
	/** Log scale: the distance, m, that sits a tenth of the way out. */
	inner: number;
	radius: number;
}

/** A scale that fits distances from `nearest` to `farthest` into `radius` px. */
export function fitScale(kind: ScaleKind, nearest: number, farthest: number, radius: number): OrreryScale {
	const extent = farthest > 0 ? farthest * 1.08 : 1;
	const inner = nearest > 0 && nearest < extent ? nearest : extent / 100;
	return { kind, extent, inner, radius };
}

/** Pixels from the centre for a distance. */
export function radial(s: OrreryScale, r: number): number {
	if (r <= 0) return 0;
	if (s.kind === "linear") return (r / s.extent) * s.radius;
	// r0 chosen so `inner` lands a tenth of the way out: log(1 + r / r0) / log(1 + extent / r0).
	const r0 = s.inner / 4;
	return (Math.log1p(r / r0) / Math.log1p(s.extent / r0)) * s.radius;
}

/** A point, m, relative to the centre, to pixels relative to the centre (y down). */
export function project(s: OrreryScale, x: number, y: number): [number, number] {
	const r = Math.hypot(x, y);
	if (r === 0) return [0, 0];
	const k = radial(s, r) / r;
	return [x * k, -y * k];
}
