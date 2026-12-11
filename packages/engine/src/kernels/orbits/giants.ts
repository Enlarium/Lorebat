// Giants: docs/astronomy/physics/giants.md.
//
// Radius from mass (Chen & Kipping 2017 exponents), internal heat (Burrows & Liebert 1993 scaling),
// and the Darwin–Radau flattening, which applies to any round body. SI in and out.
import { solvePositive } from "./brent.js";
import type { GiantType } from "./types.js";
import { EARTH_MASS, EARTH_RADIUS, G, JULIAN_YEAR_S, JUPITER_MASS, JUPITER_MEAN_RADIUS, SIGMA } from "./units.js";

const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);
const NEPTUNE_MASS = 17.1 * EARTH_MASS;
const NEPTUNE_RADIUS = 3.88 * EARTH_RADIUS;

const iceBranch = (m: number) => NEPTUNE_RADIUS * (m / NEPTUNE_MASS) ** 0.59;
const gasBranch = (m: number) => JUPITER_MEAN_RADIUS * (m / JUPITER_MASS) ** -0.04;

/** Where the two branches meet, kg: the largest radius the fit gives. */
export const GIANT_RADIUS_PEAK = solvePositive((m) => iceBranch(m) - gasBranch(m), EARTH_MASS, 100 * JUPITER_MASS)!;

/** The fitted radius of a giant of mass `m` kg, m: the smaller of the two power laws. */
export function giantRadius(m: number | null): number | null {
	return ok(m) && m > 0 ? Math.min(iceBranch(m), gasBranch(m)) : null;
}

/**
 * Mass, kg, of a giant whose fitted radius, density, gravity or escape velocity matches
 * `target` through `measure(m, R(m))`. The fit rises to a peak and falls, so there are two roots;
 * ice giants take the lower, gas giants and brown dwarfs the upper.
 */
export function giantMassFrom(measure: (m: number, r: number) => number, target: number, subtype: GiantType | undefined): number | null {
	const f = (m: number) => measure(m, giantRadius(m)!) - target;
	const low = () => solvePositive(f, 0.5 * EARTH_MASS, GIANT_RADIUS_PEAK);
	const high = () => solvePositive(f, GIANT_RADIUS_PEAK, 100 * JUPITER_MASS);
	return subtype === "iceGiant" ? (low() ?? high()) : (high() ?? low());
}

/** Default moment of inertia factor k. */
export function giantInertia(subtype: GiantType | undefined): number {
	return subtype === "iceGiant" ? 0.23 : 0.25;
}

/** Internal heat, W, of a gas giant or brown dwarf of mass `m` at age `t` s, anchored to Jupiter's 3.3 × 10¹⁷ W at 4.6 Gyr. */
export function internalHeat(m: number | null, t: number | null): number | null {
	if (!ok(m) || !ok(t) || !(m > 0) || !(t > 0)) return null;
	return 3.3e17 * (t / (4.6e9 * JULIAN_YEAR_S)) ** -1.3 * (m / JUPITER_MASS) ** 2.64;
}

/** The temperature a body of radius `r` radiates internal heat `L` at, K. */
export function internalTemperature(L: number | null, r: number | null): number | null {
	return ok(L) && ok(r) && L > 0 && r > 0 ? (L / (4 * Math.PI * r * r * SIGMA)) ** 0.25 : null;
}

/** Effective temperature from starlight and internal heat: (T_eq⁴ + T_int⁴)^¼. */
export function effectiveTemperature(Teq: number | null, Tint: number | null): number | null {
	if (!ok(Teq) && !ok(Tint)) return null;
	return ((ok(Teq) ? Teq ** 4 : 0) + (ok(Tint) ? Tint ** 4 : 0)) ** 0.25;
}

/** Darwin–Radau flattening of a body of mass `m`, mean radius `r`, rotating in `P` s, with inertia factor `k`. */
export function flattening(m: number | null, r: number | null, P: number | null, k: number | null): number | null {
	if (!ok(m) || !ok(r) || !ok(P) || !ok(k) || !(m > 0) || !(r > 0) || !(P > 0) || !(k > 0)) return null;
	const w = (2 * Math.PI) / P;
	const q = (w * w * r ** 3) / (G * m);
	return (2.5 * q) / (1 + 6.25 * (1 - 1.5 * k) ** 2);
}

/** The subtype's usual mass range, kg. */
export const GIANT_MASS_RANGE: Readonly<Record<GiantType, readonly [number, number]>> = {
	iceGiant: [10 * EARTH_MASS, 50 * EARTH_MASS],
	gasGiant: [0.1 * JUPITER_MASS, 13 * JUPITER_MASS],
	brownDwarf: [13 * JUPITER_MASS, 80 * JUPITER_MASS],
};
