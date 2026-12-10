// Two-body Keplerian orbits: docs/design/astronomy.md#derived-values.
//
// Pure double-precision functions in SI units: positions on an orbit from its elements.

const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;

/** Solves Kepler's equation M = E − e sin E for the eccentric anomaly E, by Newton's method. */
export function eccentricAnomaly(meanAnomaly: number, e: number): number {
	const M = ((meanAnomaly % TAU) + TAU) % TAU;
	let E = e < 0.8 ? M : Math.PI;
	for (let i = 0; i < 64; i++) {
		const f = E - e * Math.sin(E) - M;
		const step = f / (1 - e * Math.cos(E));
		E -= step;
		if (Math.abs(step) < 1e-14) break;
	}
	return E;
}

export interface Elements {
	/** Semi-major axis, m. */
	a: number;
	e: number;
	/** Period, s. */
	period: number;
	/** Inclination, ascending node and argument of periapsis, degrees. */
	inclination: number;
	ascendingNode: number;
	periapsisArgument: number;
	/** Mean anomaly at the epoch, degrees. */
	meanAnomaly: number;
}

export type Vec3 = [number, number, number];

/** Position relative to the parent, m, at `seconds` after the epoch. */
export function positionAt(el: Elements, seconds: number): Vec3 {
	const M = el.meanAnomaly * RAD + (TAU * seconds) / el.period;
	const E = eccentricAnomaly(M, el.e);
	const x = el.a * (Math.cos(E) - el.e);
	const y = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
	return rotate(el, x, y);
}

/** Halvings of the step toward the body, each side of it: the last is a 4096th of a step. */
const FINE = 12;

/**
 * Points along the whole orbit, relative to the parent, for drawing. Given `seconds` after the
 * epoch, the path starts and ends at the body's position then, exactly as positionAt places it,
 * and its steps halve toward it on both sides, so the line runs through the body however closely
 * it is viewed (a chord between coarse samples falls inside the ellipse, and a nonlinear scale
 * bends it further).
 */
export function orbitPath(el: Elements, samples = 96, seconds?: number): Vec3[] {
	const b = el.a * Math.sqrt(1 - el.e * el.e);
	const at = (E: number) => rotate(el, el.a * (Math.cos(E) - el.e), b * Math.sin(E));
	const step = TAU / samples;
	if (seconds === undefined) return Array.from({ length: samples + 1 }, (_, i) => at(step * i));
	const E0 = eccentricAnomaly(el.meanAnomaly * RAD + (TAU * seconds) / el.period, el.e);
	const offsets = [0];
	for (let k = FINE; k >= 1; k--) offsets.push(step / 2 ** k);
	for (let i = 1; i < samples; i++) offsets.push(step * i);
	for (let k = 1; k <= FINE; k++) offsets.push(TAU - step / 2 ** k);
	const out = offsets.map((d) => at(E0 + d));
	// Closed on the body's own point, not a recomputed one a rounding away from it.
	out.push(out[0]!);
	return out;
}

/**
 * The orbit's axes in the parent's reference frame: towards periapsis, 90° on in the direction of
 * motion, and the orbit's normal (the direction of its angular momentum).
 */
export function orbitBasis(el: Pick<Elements, "inclination" | "ascendingNode" | "periapsisArgument">): [Vec3, Vec3, Vec3] {
	const O = el.ascendingNode * RAD;
	const w = el.periapsisArgument * RAD;
	const i = el.inclination * RAD;
	const cO = Math.cos(O), sO = Math.sin(O), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(i), si = Math.sin(i);
	return [
		[cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si],
		[-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si],
		[sO * si, -cO * si, ci],
	];
}

/** From the orbital plane (x towards periapsis) to the parent's reference frame. */
function rotate(el: Elements, x: number, y: number): Vec3 {
	const [p, q] = orbitBasis(el);
	return [p[0] * x + q[0] * y, p[1] * x + q[1] * y, p[2] * x + q[2] * y];
}

export function distance(a: Vec3, b: Vec3): number {
	return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
