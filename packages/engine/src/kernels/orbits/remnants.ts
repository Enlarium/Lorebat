// Stellar remnants: docs/design/astronomy.md#stellar-remnants.
//
// White dwarfs cool, neutron stars are small and fast, black holes have only a horizon. SI in and
// out; null when an input is missing or out of range.
import { C, G, JULIAN_YEAR_S, SOLAR_LUMINOSITY, SOLAR_MASS, SOLAR_RADIUS } from "./units.js";

const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);

/** The Chandrasekhar mass, solar masses. */
export const CHANDRASEKHAR = 1.44;
/** Typical neutron-star radius, m. */
export const NEUTRON_STAR_RADIUS = 12_000;

/** White-dwarf radius, m (Nauenberg 1972); null at or above the Chandrasekhar mass. */
export function whiteDwarfRadius(m: number | null): number | null {
	if (!ok(m) || !(m > 0)) return null;
	const x = m / SOLAR_MASS / CHANDRASEKHAR;
	if (x >= 1) return null;
	return 0.0126 * SOLAR_RADIUS * Math.sqrt(x ** (-2 / 3) - x ** (2 / 3));
}

/** White-dwarf luminosity, W, after cooling for `t` s (Mestel 1952, carbon–oxygen core). */
export function whiteDwarfLuminosity(m: number | null, t: number | null): number | null {
	if (!ok(m) || !ok(t) || !(m > 0) || !(t > 0)) return null;
	const M = m / SOLAR_MASS;
	const years = t / JULIAN_YEAR_S;
	return ((8.8e6 * M ** (5 / 7)) / years) ** (7 / 5) * SOLAR_LUMINOSITY;
}

/**
 * The progenitor's mass, kg, of a white dwarf of mass `m` (the initial–final mass relation of
 * Kalirai et al. 2008, M_f = 0.109 M_i + 0.394). Used to default the cooling age.
 */
export function progenitorMass(m: number | null): number | null {
	if (!ok(m) || !(m > 0)) return null;
	const Mi = (m / SOLAR_MASS - 0.394) / 0.109;
	return Mi > 0.5 ? Mi * SOLAR_MASS : null;
}

/** Schwarzschild radius r_s = 2GM / c², m. */
export function schwarzschildRadius(m: number | null): number | null {
	return ok(m) && m > 0 ? (2 * G * m) / (C * C) : null;
}

/** Event horizon r₊ = GM / c² (1 + √(1 − a*²)), m. */
export function eventHorizon(m: number | null, spin: number): number | null {
	if (!ok(m) || !(m > 0) || !(spin >= 0 && spin < 1)) return null;
	return ((G * m) / (C * C)) * (1 + Math.sqrt(1 - spin * spin));
}

/** Prograde photon-sphere radius, m: 1.5 r_s without spin (Bardeen, Press & Teukolsky 1972). */
export function photonSphere(m: number | null, spin: number): number | null {
	if (!ok(m) || !(m > 0) || !(spin >= 0 && spin < 1)) return null;
	return ((2 * G * m) / (C * C)) * (1 + Math.cos((2 / 3) * Math.acos(-spin)));
}

/** The innermost stable circular orbit, prograde, in units of GM / c²: 6 without spin, 1 at maximum spin. */
export function iscoUnits(spin: number): number {
	const z1 = 1 + Math.cbrt(1 - spin * spin) * (Math.cbrt(1 + spin) + Math.cbrt(1 - spin));
	const z2 = Math.sqrt(3 * spin * spin + z1 * z1);
	return 3 + z2 - Math.sqrt((3 - z1) * (3 + z1 + 2 * z2));
}

/** Innermost stable circular orbit, m: 3 r_s without spin. */
export function isco(m: number | null, spin: number): number | null {
	if (!ok(m) || !(m > 0) || !(spin >= 0 && spin < 1)) return null;
	return ((G * m) / (C * C)) * iscoUnits(spin);
}

/** Radiative efficiency of a thin disc ending at the ISCO: about 0.06 without spin, 0.42 at maximum. */
export function accretionEfficiency(spin: number): number {
	return 1 - Math.sqrt(1 - 2 / (3 * iscoUnits(spin)));
}

/** Accretion luminosity L = η Ṁ c², W. */
export function accretionLuminosity(rate: number | null, efficiency: number | null): number | null {
	return ok(rate) && ok(efficiency) && rate > 0 && efficiency > 0 ? efficiency * rate * C * C : null;
}

/** The ranges outside which a remnant is implausible, solar masses. */
export const REMNANT_MASS_RANGE = { whiteDwarf: [0.17, CHANDRASEKHAR], neutronStar: [1.1, 2.3], blackHole: [3, Infinity] } as const;
