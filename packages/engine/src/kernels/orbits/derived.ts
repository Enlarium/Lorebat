// Derived values: the formula table of docs/design/astronomy.md#derived-values.
//
// SI in, SI out, null when an input is missing or out of range.
import { AU, G, SIGMA, SOLAR_LUMINOSITY } from "./units.js";

type N = number | null | undefined;
const ok = (...xs: N[]): boolean => xs.every((x) => typeof x === "number" && Number.isFinite(x));

/** Solar day of a body rotating in `sidereal` s on an orbit of `period` s. Null when locked. */
export function solarDay(sidereal: N, period: N, retrograde = false): number | null {
	if (!ok(sidereal, period) || !(sidereal! > 0) || !(period! > 0)) return null;
	const inv = retrograde ? 1 / sidereal! + 1 / period! : 1 / sidereal! - 1 / period!;
	if (Math.abs(inv) < 1e-12 / sidereal!) return null;
	return Math.abs(1 / inv);
}

/** Synodic period of two periods: 1 / S = |1 / P₁ − 1 / P₂|. */
export function synodic(p1: N, p2: N): number | null {
	if (!ok(p1, p2) || !(p1! > 0) || !(p2! > 0)) return null;
	const inv = Math.abs(1 / p1! - 1 / p2!);
	if (inv < 1e-15 * Math.max(1 / p1!, 1 / p2!)) return null;
	return 1 / inv;
}

export function surfaceGravity(m: N, r: N): number | null {
	return ok(m, r) && m! > 0 && r! > 0 ? (G * m!) / (r! * r!) : null;
}

export function escapeVelocity(m: N, r: N): number | null {
	return ok(m, r) && m! > 0 && r! > 0 ? Math.sqrt((2 * G * m!) / r!) : null;
}

export function density(m: N, r: N): number | null {
	return ok(m, r) && m! > 0 && r! > 0 ? (3 * m!) / (4 * Math.PI * r! ** 3) : null;
}

/** Flux from a luminosity at a distance, W/m². */
export function insolation(L: N, d: N): number | null {
	return ok(L, d) && L! > 0 && d! > 0 ? L! / (4 * Math.PI * d! * d!) : null;
}

/** Equilibrium temperature, K, for a fast rotator. */
export function equilibriumTemperature(L: N, albedo: N, d: N): number | null {
	if (!ok(L, albedo, d) || !(L! > 0) || !(d! > 0) || albedo! < 0 || albedo! > 1) return null;
	return ((L! * (1 - albedo!)) / (16 * Math.PI * SIGMA * d! * d!)) ** 0.25;
}

/** Habitable zone, m, from a luminosity in W. */
export function habitableZone(L: N): { inner: number; outer: number } | null {
	if (!ok(L) || !(L! > 0)) return null;
	const l = L! / SOLAR_LUMINOSITY;
	return { inner: Math.sqrt(l / 1.1) * AU, outer: Math.sqrt(l / 0.53) * AU };
}

/** Hill radius of a body of mass m on an orbit (a, e) around mass M. */
export function hillRadius(a: N, e: N, m: N, M: N): number | null {
	if (!ok(a, e, m, M) || !(a! > 0) || !(m! > 0) || !(M! > 0)) return null;
	return a! * (1 - e!) * Math.cbrt(m! / (3 * M!));
}

/** Rigid-body Roche limit of a satellite of density ρm around a primary of radius R and density ρM. */
export function rocheLimit(R: N, rhoM: N, rhom: N): number | null {
	if (!ok(R, rhoM, rhom) || !(R! > 0) || !(rhoM! > 0) || !(rhom! > 0)) return null;
	return R! * Math.cbrt((2 * rhoM!) / rhom!);
}

/** Angular diameter, radians, of a body of radius r seen from distance d. */
export function angularSize(r: N, d: N): number | null {
	return ok(r, d) && r! > 0 && d! > r! ? 2 * Math.atan(r! / d!) : null;
}

/** x mod 1, in [0, 1). */
const frac = (x: number): number => x - Math.floor(x);

/**
 * When a body's mean longitude Ω + ω + M, in degrees, is next 0 on or after its epoch: the
 * reference instant of its year. Days after `epochDay`, in [0, period); `periodDays` > 0.
 * Mean longitudes are measured in each orbit's own plane: no Kepler solve, so the result is
 * linear in the given values.
 */
export function meanLongitudeZero(longitudeDeg: number, periodDays: number): number {
	return frac(-longitudeDeg / 360) * periodDays;
}

/**
 * When a satellite next reaches mean conjunction with the star its parent orbits (a new moon),
 * on or after `day`: days after `day`, in [0, synodic period). `satLongitudeDeg` is the
 * satellite's mean longitude at `day`, `parentLongitudeDeg` its parent's; periods are sidereal,
 * in days.
 */
export function meanConjunction(satLongitudeDeg: number, satPeriodDays: number, parentLongitudeDeg: number, parentPeriodDays: number): number | null {
	const rate = 1 / satPeriodDays - 1 / parentPeriodDays;
	if (!Number.isFinite(rate) || rate === 0) return null;
	// The satellite stands between its parent and the star when it is 180° from where its parent
	// is seen from the star.
	const gap = (satLongitudeDeg - parentLongitudeDeg - 180) / 360;
	return frac(rate > 0 ? -gap : gap) / Math.abs(rate);
}
