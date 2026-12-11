// Orbits and the relations every body shares: docs/astronomy/physics/all-bodies.md,
// #orbiting-bodies.
//
// SI in, SI out, null when an input is missing or out of range.
import { G, SIGMA } from "./units.js";

type N = number | null | undefined;
const ok = (...xs: N[]): boolean => xs.every((x) => typeof x === "number" && Number.isFinite(x));
const TAU = 2 * Math.PI;

export function surfaceGravity(m: N, r: N): number | null {
	return ok(m, r) && m! > 0 && r! > 0 ? (G * m!) / (r! * r!) : null;
}

export function escapeVelocity(m: N, r: N): number | null {
	return ok(m, r) && m! > 0 && r! > 0 ? Math.sqrt((2 * G * m!) / r!) : null;
}

export function density(m: N, r: N): number | null {
	return ok(m, r) && m! > 0 && r! > 0 ? (3 * m!) / (4 * Math.PI * r! ** 3) : null;
}

/** Equatorial rotational velocity 2πR / P_rot. */
export function equatorialVelocity(r: N, P: N): number | null {
	return ok(r, P) && r! > 0 && P! > 0 ? (TAU * r!) / P! : null;
}

/** The bulk quantities that, two at a time, fix mass and radius. */
export type BulkKey = "mass" | "radius" | "density" | "gravity" | "escapeVelocity";

/** One of the bulk quantities from mass and radius. */
export function bulkMeasure(key: BulkKey, m: number, r: number): number {
	switch (key) {
		case "mass":
			return m;
		case "radius":
			return r;
		case "density":
			return (3 * m) / (4 * Math.PI * r ** 3);
		case "gravity":
			return (G * m) / (r * r);
		case "escapeVelocity":
			return Math.sqrt((2 * G * m) / r);
	}
}

/**
 * Mass and radius from any two of mass, radius, density, gravity and escape velocity: solve for
 * the radius first, then M = g R² / G (or ρ · 4π R³ / 3 without g).
 */
export function massRadiusFromPair(x: Partial<Record<BulkKey, number>>): { mass: number; radius: number } | null {
	const { mass: M, radius: R, density: rho, gravity: g, escapeVelocity: v } = x;
	let r: number | undefined;
	if (R !== undefined) r = R;
	else if (M !== undefined && rho !== undefined) r = Math.cbrt((3 * M) / (4 * Math.PI * rho));
	else if (M !== undefined && g !== undefined) r = Math.sqrt((G * M) / g);
	else if (M !== undefined && v !== undefined) r = (2 * G * M) / (v * v);
	else if (rho !== undefined && g !== undefined) r = (3 * g) / (4 * Math.PI * G * rho);
	else if (g !== undefined && v !== undefined) r = (v * v) / (2 * g);
	else if (rho !== undefined && v !== undefined) r = v * Math.sqrt(3 / (8 * Math.PI * G * rho));
	if (r === undefined || !(r > 0) || !Number.isFinite(r)) return null;
	let m: number | undefined = M;
	if (m === undefined && g !== undefined) m = (g * r * r) / G;
	else if (m === undefined && rho !== undefined) m = (rho * 4 * Math.PI * r ** 3) / 3;
	else if (m === undefined && v !== undefined) m = (v * v * r) / (2 * G);
	return m !== undefined && m > 0 && Number.isFinite(m) ? { mass: m, radius: r } : null;
}

/** Orbital period from semi-major axis and μ = G(M + m). */
export function periodFromAxis(a: N, mu: N): number | null {
	return ok(a, mu) && a! > 0 && mu! > 0 ? TAU * Math.sqrt((a! * a! * a!) / mu!) : null;
}

/** Semi-major axis from orbital period and μ. */
export function axisFromPeriod(period: N, mu: N): number | null {
	return ok(period, mu) && period! > 0 && mu! > 0 ? Math.cbrt((mu! * period! * period!) / (TAU * TAU)) : null;
}

export interface OrbitShape {
	semiMajorAxis: number | null;
	period: number | null;
	eccentricity: number | null;
	periapsis: number | null;
	apoapsis: number | null;
}

export type OrbitInputs = Partial<Record<keyof OrbitShape, number>>;

/**
 * The orbit-shape group: any two of a, T, e, r_peri and r_apo (not a with T) give the rest. With
 * T pinned, a comes from it first, which needs μ. An error names the input that has no solution.
 */
export function orbitShape(x: OrbitInputs, mu: number | null): OrbitShape | { error: string; field: keyof OrbitShape } {
	let a = x.semiMajorAxis;
	if (a === undefined && x.period !== undefined) a = axisFromPeriod(x.period, mu) ?? undefined;
	const { eccentricity: e0, periapsis: rp, apoapsis: ra } = x;
	if (e0 !== undefined && !(e0 >= 0 && e0 < 1)) return { error: "An eccentricity must be at least 0 and below 1.", field: "eccentricity" };
	let a1: number | undefined, e: number | undefined;
	if (rp !== undefined && ra !== undefined) {
		if (rp > ra) return { error: "The periapsis can't be farther than the apoapsis.", field: "periapsis" };
		a1 = (rp + ra) / 2;
		e = (ra - rp) / (ra + rp);
	} else if (a !== undefined && e0 !== undefined) {
		a1 = a;
		e = e0;
	} else if (a !== undefined && rp !== undefined) {
		if (rp > a) return { error: "The periapsis can't be farther than the semi-major axis.", field: "periapsis" };
		a1 = a;
		e = 1 - rp / a;
	} else if (a !== undefined && ra !== undefined) {
		if (ra < a || ra >= 2 * a) return { error: "The apoapsis must be at least the semi-major axis and below twice it.", field: "apoapsis" };
		a1 = a;
		e = ra / a - 1;
	} else if (e0 !== undefined && rp !== undefined) {
		a1 = rp / (1 - e0);
		e = e0;
	} else if (e0 !== undefined && ra !== undefined) {
		a1 = ra / (1 + e0);
		e = e0;
	} else {
		// Incomplete: report what is known.
		a1 = a;
		e = e0;
	}
	const sa = a1 ?? null, se = e ?? null;
	return {
		semiMajorAxis: sa,
		eccentricity: se,
		period: x.period ?? periodFromAxis(sa, mu),
		periapsis: sa !== null && se !== null ? sa * (1 - se) : (rp ?? null),
		apoapsis: sa !== null && se !== null ? sa * (1 + se) : (ra ?? null),
	};
}

/** Orbital angular momentum L = mM / (M + m) √(G(M + m) a (1 − e²)). */
export function orbitalMomentum(m: N, M: N, a: N, e: N): number | null {
	if (!ok(m, M, a, e) || !(m! > 0) || !(M! > 0) || !(a! > 0) || !(e! >= 0 && e! < 1)) return null;
	return ((m! * M!) / (M! + m!)) * Math.sqrt(G * (M! + m!) * a! * (1 - e! * e!));
}

/** Spin angular momentum L = k m R² 2π / P_rot. */
export function spinMomentum(k: N, m: N, r: N, P: N): number | null {
	return ok(k, m, r, P) && k! > 0 && m! > 0 && r! > 0 && P! > 0 ? (k! * m! * r! * r! * TAU) / P! : null;
}

/**
 * Sidereal rotation from a solar day against a year `Ty` (the star-orbiting ancestor's period):
 * prograde fast 1/P = 1/T_sol + 1/T_orb, prograde slow 1/P = 1/T_orb − 1/T_sol (only when T_sol >
 * T_orb), retrograde 1/P = 1/T_sol − 1/T_orb (only when T_sol < T_orb). Without a year, the solar
 * day is the rotation.
 */
export function rotationFromSolarDay(Ts: number, Ty: number | null, retrograde: boolean, slow: boolean): number | { error: string } {
	if (!(Ts > 0)) return { error: "A solar day must be positive." };
	if (Ty === null) return Ts;
	if (Math.abs(Ts - Ty) <= 1e-12 * Ty && !retrograde && slow) return { error: "A solar day as long as the year means the body is tidally locked; use locked rotation instead." };
	if (retrograde) {
		if (!(Ts < Ty)) return { error: "A retrograde body's solar day must be shorter than its year." };
		return 1 / (1 / Ts - 1 / Ty);
	}
	if (slow) {
		if (!(Ts > Ty)) return { error: "Spinning slower than it orbits needs a solar day longer than the year." };
		return 1 / (1 / Ty - 1 / Ts);
	}
	return 1 / (1 / Ts + 1 / Ty);
}

/** Solar day from a sidereal rotation and a year: 1/T_sol = |1/P_rot ∓ 1/T_orb|, minus when prograde. Null when locked. */
export function solarDay(P: N, Ty: N, retrograde: boolean): number | null {
	if (!ok(P) || !(P! > 0)) return null;
	if (!ok(Ty) || !(Ty! > 0)) return P!;
	const inv = Math.abs(1 / P! + (retrograde ? 1 : -1) / Ty!);
	return inv < 1e-12 / P! ? null : 1 / inv;
}

/** Synodic period of two periods: 1 / S = |1 / P₁ − 1 / P₂|. */
export function synodic(p1: N, p2: N): number | null {
	if (!ok(p1, p2) || !(p1! > 0) || !(p2! > 0)) return null;
	const inv = Math.abs(1 / p1! - 1 / p2!);
	if (inv < 1e-15 * Math.max(1 / p1!, 1 / p2!)) return null;
	return 1 / inv;
}

/** Stellar flux, time-averaged over an eccentric orbit: S = L / (4π a² √(1 − e²)), W/m². */
export function flux(L: N, a: N, e: N = 0): number | null {
	return ok(L, a, e) && L! > 0 && a! > 0 && e! >= 0 && e! < 1 ? L! / (4 * Math.PI * a! * a! * Math.sqrt(1 - e! * e!)) : null;
}

/** Equilibrium temperature (S(1 − A) / fσ)^¼, K: f = 4 when heat spreads around the body, 2 for the day side of a locked airless body. */
export function equilibriumTemperature(S: N, albedo: N, f = 4): number | null {
	if (!ok(S, albedo) || !(S! > 0) || albedo! < 0 || albedo! > 1) return null;
	return ((S! * (1 - albedo!)) / (f * SIGMA)) ** 0.25;
}

/** Hill radius r_H ≈ a(1 − e) ∛(m / 3M). */
export function hillRadius(a: N, e: N, m: N, M: N): number | null {
	if (!ok(a, e, m, M) || !(a! > 0) || !(m! > 0) || !(M! > 0)) return null;
	return a! * (1 - e!) * Math.cbrt(m! / (3 * M!));
}

/** Roche limit of a satellite of density ρs around a primary of radius R and density ρ: k R (ρ / ρs)^⅓, k = 2.44 fluid or 1.26 rigid. */
export function rocheLimit(R: N, rho: N, rhoS: N, rigid: boolean): number | null {
	if (!ok(R, rho, rhoS) || !(R! > 0) || !(rho! > 0) || !(rhoS! > 0)) return null;
	return (rigid ? 1.26 : 2.44) * R! * Math.cbrt(rho! / rhoS!);
}

/** The barycenter's distance from the parent's center: a m / (M + m). */
export function barycenterOffset(a: N, m: N, M: N): number | null {
	return ok(a, m, M) && a! > 0 && m! >= 0 && M! > 0 ? (a! * m!) / (M! + m!) : null;
}

/** The radius at which a satellite's period equals this body's rotation: ∛(G m P² / 4π²). */
export function synchronousOrbit(m: N, P: N): number | null {
	return ok(m, P) && m! > 0 && P! > 0 ? Math.cbrt((G * m! * P! * P!) / (TAU * TAU)) : null;
}

/**
 * Where satellites stay for billions of years inside a Hill radius r_H (without the (1 − e)
 * factor), by the parent's and the satellite's eccentricities (Domingos, Winter & Yokoyama 2006).
 */
export function stableSatelliteLimit(rH: N, eParent: N, eSat: N, retrograde: boolean): number | null {
	if (!ok(rH, eParent, eSat) || !(rH! > 0)) return null;
	const a = retrograde ? 0.9309 * rH! * (1 - 1.0764 * eParent! - 0.9812 * eSat!) : 0.4895 * rH! * (1 - 1.0305 * eParent! - 0.2738 * eSat!);
	return a > 0 ? a : 0;
}

/**
 * Tidal drift of a satellite's orbit, m/s: da/dt = ±3 (k₂/Q) (m / M) (R / a)⁵ n a, with the
 * parent's k₂/Q and radius R; negative inside the synchronous orbit.
 */
export function tidalDrift(k2Q: N, m: N, M: N, R: N, a: N, T: N, inward: boolean): number | null {
	if (!ok(k2Q, m, M, R, a, T) || !(k2Q! > 0) || !(m! > 0) || !(M! > 0) || !(R! > 0) || !(a! > 0) || !(T! > 0)) return null;
	const n = TAU / T!;
	return (inward ? -3 : 3) * k2Q! * (m! / M!) * (R! / a!) ** 5 * n * a!;
}

/** Time to drift inward from a₀ to a₁ under tidalDrift (which goes as a^(−11/2)), s. */
export function decayTime(rate: number, a0: number, a1: number): number | null {
	if (!(rate < 0) || !(a0 > a1) || !(a1 > 0)) return null;
	const C = -rate * a0 ** 5.5;
	return (a0 ** 6.5 - a1 ** 6.5) / (6.5 * C);
}

/** Angular diameter, radians, of a body of radius r seen from distance d. */
export function angularSize(r: N, d: N): number | null {
	return ok(r, d) && r! > 0 && d! > r! ? 2 * Math.atan(r! / d!) : null;
}

/** x mod 1, in [0, 1). */
const frac = (x: number): number => x - Math.floor(x);

/**
 * When a body's mean longitude Ω + ω + M, in degrees, is next 0 on or after its epoch: the
 * reference instant of its year. Time after the epoch, in [0, period), in the period's unit
 * (seconds, as callers use it); `period` > 0.
 * Mean longitudes are measured in each orbit's own plane: no Kepler solve, so the result is
 * linear in the given values.
 */
export function meanLongitudeZero(longitudeDeg: number, period: number): number {
	return frac(-longitudeDeg / 360) * period;
}

/**
 * When a satellite next reaches mean conjunction with the star its parent orbits (a new moon),
 * on or after an instant: the time after it, in [0, synodic period). `satLongitudeDeg` is the
 * satellite's mean longitude at that instant, `parentLongitudeDeg` its parent's; periods are
 * sidereal, and the result is in their unit (seconds, as callers use it).
 */
export function meanConjunction(satLongitudeDeg: number, satPeriod: number, parentLongitudeDeg: number, parentPeriod: number): number | null {
	const rate = 1 / satPeriod - 1 / parentPeriod;
	if (!Number.isFinite(rate) || rate === 0) return null;
	// The satellite stands between its parent and the star when it is 180° from where its parent
	// is seen from the star.
	const gap = (satLongitudeDeg - parentLongitudeDeg - 180) / 360;
	return frac(rate > 0 ? -gap : gap) / Math.abs(rate);
}
