// Two-body Keplerian orbits: docs/design/astronomy.md#derived-values.
//
// Pure double-precision functions in SI units. Each returns null when its inputs can't give a
// result, so a sky that gives only some values shows only what follows from them.

const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;

/** Orbital period from semi-major axis and μ = G(M + m). */
export function periodFromAxis(a: number, mu: number): number | null {
	if (!(a > 0) || !(mu > 0)) return null;
	return TAU * Math.sqrt((a * a * a) / mu);
}

/** Semi-major axis from orbital period and μ. */
export function axisFromPeriod(period: number, mu: number): number | null {
	if (!(period > 0) || !(mu > 0)) return null;
	return Math.cbrt((mu * period * period) / (TAU * TAU));
}

/** Orbital angular momentum L = m √(μ a (1 − e²)) of a body of mass m. */
export function orbitalMomentum(e: number, m: number, mu: number, a: number): number | null {
	if (!(m > 0) || !(mu > 0) || !(a > 0) || !(e >= 0 && e < 1)) return null;
	return m * Math.sqrt(mu * a * (1 - e * e));
}

/**
 * Eccentricity from orbital angular momentum. Null if L is more than a circular orbit allows,
 * beyond the rounding of a typed value: up to 10⁻⁵ over is taken as circular.
 */
export function eccentricityFromMomentum(L: number, m: number, mu: number, a: number): number | null {
	if (!(L > 0) || !(m > 0) || !(mu > 0) || !(a > 0)) return null;
	const h = L / m;
	const x = (h * h) / (mu * a);
	if (x > 1 + 1e-5) return null;
	return Math.sqrt(Math.max(0, 1 - x));
}

/** Spin angular momentum L = k m r² ω. */
export function spinMomentum(period: number, m: number, r: number, k: number): number | null {
	if (!(period > 0) || !(m > 0) || !(r > 0) || !(k > 0)) return null;
	return (k * m * r * r * TAU) / period;
}

/** Rotation period from spin angular momentum. */
export function spinPeriod(L: number, m: number, r: number, k: number): number | null {
	if (!(L > 0) || !(m > 0) || !(r > 0) || !(k > 0)) return null;
	return (k * m * r * r * TAU) / L;
}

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

/** Points along the whole orbit, relative to the parent, for drawing. */
export function orbitPath(el: Elements, samples = 96): Vec3[] {
	const out: Vec3[] = [];
	const b = el.a * Math.sqrt(1 - el.e * el.e);
	for (let i = 0; i <= samples; i++) {
		const E = (TAU * i) / samples;
		out.push(rotate(el, el.a * (Math.cos(E) - el.e), b * Math.sin(E)));
	}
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
