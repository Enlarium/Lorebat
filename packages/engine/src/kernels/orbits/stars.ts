// Stars: docs/astronomy/physics/stars.md.
//
// Main-sequence fits of mass, their inverses, Stefan–Boltzmann, spectral type, life stage, the
// habitable zone and the frost line. Fits work in solar units; functions take and give SI. Null
// when an input is missing or out of range. Simple fits, good for worldbuilding, not stellar
// evolution.
import { solvePositive } from "./brent.js";
import type { LifeStage, RemnantType } from "./types.js";
import { AU, JULIAN_YEAR_S, SIGMA, SOLAR_LUMINOSITY, SOLAR_MASS, SOLAR_RADIUS, SOLAR_TEMPERATURE } from "./units.js";

const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);
const GYR = 1e9 * JULIAN_YEAR_S;

/** The range of stellar masses the fits cover, solar masses. */
export const STAR_MASS_RANGE: readonly [number, number] = [0.08, 150];

/** Main-sequence luminosity, solar units, of a star of `M` solar masses. */
export function fitLuminosity(M: number): number {
	return M < 0.43 ? 0.23 * M ** 2.3 : M < 2 ? M ** 4 : M < 55 ? 1.4 * M ** 3.5 : 32_000 * M;
}

/** Main-sequence radius, solar units. */
export function fitRadius(M: number): number {
	return M < 1 ? M ** 0.8 : M ** 0.57;
}

/** Effective temperature, K, from luminosity and radius in solar units. */
export function temperatureSolar(L: number, R: number): number {
	return SOLAR_TEMPERATURE * L ** 0.25 * R ** -0.5;
}

/** Main-sequence effective temperature, K, of a star of `M` solar masses. */
export function fitTemperature(M: number): number {
	return temperatureSolar(fitLuminosity(M), fitRadius(M));
}

/**
 * Mass, solar units, from a main-sequence luminosity in solar units: the inverse fit, on the
 * branch whose mass range holds the result.
 */
export function massFromLuminosity(L: number): number | null {
	if (!(L > 0)) return null;
	const branches: [number, number, (l: number) => number][] = [
		[0, 0.43, (l) => (l / 0.23) ** (1 / 2.3)],
		[0.43, 2, (l) => l ** 0.25],
		[2, 55, (l) => (l / 1.4) ** (1 / 3.5)],
		[55, Infinity, (l) => l / 32_000],
	];
	for (const [lo, hi, f] of branches) {
		const M = f(L);
		if (M >= lo && M < hi) return M;
	}
	// The piecewise fits leave small gaps at their boundaries: solve numerically there.
	return solvePositive((M) => fitLuminosity(M) - L, 1e-3, 1e4);
}

/** Mass, solar units, from a main-sequence radius in solar units. */
export function massFromRadius(R: number): number | null {
	if (!(R > 0)) return null;
	return R < 1 ? R ** (1 / 0.8) : R ** (1 / 0.57);
}

/** Mass, solar units, from a main-sequence effective temperature, K: solved numerically. */
export function massFromTemperature(T: number): number | null {
	if (!(T > 0)) return null;
	return solvePositive((M) => fitTemperature(M) - T, 0.01, 1000);
}

/** L = 4π R² σ T⁴, solved for whichever of the three is null (SI). */
export function stefanBoltzmann(R: number | null, L: number | null, T: number | null): { R: number | null; L: number | null; T: number | null } {
	if (R !== null && T !== null && L === null) return { R, T, L: R > 0 && T > 0 ? 4 * Math.PI * R * R * SIGMA * T ** 4 : null };
	if (R !== null && L !== null && T === null) return { R, L, T: R > 0 && L > 0 ? (L / (4 * Math.PI * R * R * SIGMA)) ** 0.25 : null };
	if (L !== null && T !== null && R === null) return { L, T, R: L > 0 && T > 0 ? Math.sqrt(L / (4 * Math.PI * SIGMA * T ** 4)) : null };
	return { R, L, T };
}

/** The spectral letters by effective temperature, K, hot end first; L, T and Y are for brown dwarfs. */
export const SPECTRAL_BANDS: readonly { letter: string; hot: number; cool: number }[] = [
	{ letter: "O", hot: 50_000, cool: 30_000 },
	{ letter: "B", hot: 30_000, cool: 10_000 },
	{ letter: "A", hot: 10_000, cool: 7_500 },
	{ letter: "F", hot: 7_500, cool: 6_000 },
	{ letter: "G", hot: 6_000, cool: 5_200 },
	{ letter: "K", hot: 5_200, cool: 3_700 },
	{ letter: "M", hot: 3_700, cool: 2_400 },
	{ letter: "L", hot: 2_400, cool: 1_300 },
	{ letter: "T", hot: 1_300, cool: 550 },
	{ letter: "Y", hot: 550, cool: 250 },
];

/**
 * Letter and subclass to a tenth, such as "G2" or "F9.2", from an effective temperature: subclass 0
 * at the hot end of the band. Cut off rather than rounded, so it never reaches the next letter.
 */
export function spectralClass(T: number | null): string | null {
	if (!ok(T) || !(T > 0)) return null;
	const band = SPECTRAL_BANDS.find((b) => T >= b.cool) ?? SPECTRAL_BANDS[SPECTRAL_BANDS.length - 1]!;
	const s = Math.max(0, Math.min(9.9, Math.floor((100 * (band.hot - T)) / (band.hot - band.cool) + 1e-9) / 10));
	return `${band.letter}${s}`;
}

/** The effective temperature of a spectral class such as "G2" or "M4.5", K; a letter alone is its subclass 5. */
export function temperatureOfClass(type: string): number | null {
	const m = /^([OBAFGKMLTY])([0-9](?:\.[0-9]+)?)?$/.exec(type.trim());
	if (!m) return null;
	const band = SPECTRAL_BANDS.find((b) => b.letter === m[1])!;
	const s = m[2] === undefined ? 5 : Number(m[2]);
	return band.hot - (s / 10) * (band.hot - band.cool);
}

/** Main-sequence lifetime, s: 10 Gyr × M / L in solar units. */
export function mainSequenceLifetime(m: number | null, L: number | null): number | null {
	if (!ok(m) || !ok(L) || !(m > 0) || !(L > 0)) return null;
	return (10 * GYR * (m / SOLAR_MASS)) / (L / SOLAR_LUMINOSITY);
}

/** The share of the main-sequence lifetime past which a star has left the giant branch. */
export const GIANT_BRANCH_END = 1.15;

/** Main sequence below t_MS, the giant branch up to about 1.15 t_MS, ended beyond. */
export function lifeStage(age: number | null, lifetime: number | null): LifeStage | null {
	if (!ok(age) || !ok(lifetime) || !(lifetime > 0)) return null;
	return age < lifetime ? "mainSequence" : age < GIANT_BRANCH_END * lifetime ? "giantBranch" : "ended";
}

/** What a star of mass `m` kg becomes when it ends. */
export function remnantFate(m: number): RemnantType {
	const M = m / SOLAR_MASS;
	return M < 8 ? "whiteDwarf" : M < 20 ? "neutronStar" : "blackHole";
}

/**
 * A main-sequence star's luminosity at age `t`, given `Lnow` at `tNow` (Gough 1981): about 70 % of
 * today's when it formed.
 */
export function luminosityAt(Lnow: number, t: number, tNow: number): number | null {
	if (!(Lnow > 0) || !(tNow > 0) || !(t >= 0)) return null;
	return Lnow / (1 + 0.4 * (1 - t / tNow));
}

/** Kopparapu et al. (2014) habitable-zone coefficients: S_eff☉, a, b, c, d. */
const HZ_INNER = [1.107, 1.332e-4, 1.58e-8, -8.308e-12, -1.931e-15] as const;
const HZ_OUTER = [0.356, 6.171e-5, 1.698e-9, -3.198e-12, -5.575e-16] as const;
/** The effective temperatures the polynomial is fitted over, K. */
export const KOPPARAPU_RANGE: readonly [number, number] = [2600, 7200];

/**
 * The habitable zone, m: Kopparapu et al. (2014) from the effective temperature within 2,600 to
 * 7,200 K (runaway to maximum greenhouse), √(L / 1.1) to √(L / 0.53) au otherwise.
 */
export function habitableZone(L: number | null, T: number | null): { inner: number; outer: number; model: "kopparapu" | "simple" } | null {
	if (!ok(L) || !(L > 0)) return null;
	const l = L / SOLAR_LUMINOSITY;
	if (ok(T) && T >= KOPPARAPU_RANGE[0] && T <= KOPPARAPU_RANGE[1]) {
		const t = T - 5780;
		const seff = ([s, a, b, c, d]: readonly number[]) => s! + a! * t + b! * t ** 2 + c! * t ** 3 + d! * t ** 4;
		return { inner: Math.sqrt(l / seff(HZ_INNER)) * AU, outer: Math.sqrt(l / seff(HZ_OUTER)) * AU, model: "kopparapu" };
	}
	return { inner: Math.sqrt(l / 1.1) * AU, outer: Math.sqrt(l / 0.53) * AU, model: "simple" };
}

/** The water-ice line during planet formation, m: 2.7 au × √L (Hayashi 1981). */
export function frostLine(L: number | null): number | null {
	return ok(L) && L > 0 ? 2.7 * Math.sqrt(L / SOLAR_LUMINOSITY) * AU : null;
}

/** Bulk composition from [Fe/H]: Z ≈ 0.0134 × 10^[Fe/H], Y ≈ 0.248 + 1.5 Z, X = 1 − Y − Z. */
export function compositionOf(feh: number): { hydrogen: number; helium: number; metals: number } {
	const metals = 0.0134 * 10 ** feh;
	const helium = 0.248 + 1.5 * metals;
	return { hydrogen: 1 - helium - metals, helium, metals };
}

/** [Fe/H] from a metal mass fraction Z: the inverse of compositionOf. */
export function metallicityOfMetals(Z: number): number | null {
	return Z > 0 ? Math.log10(Z / 0.0134) : null;
}

/** The default variability and activity of a spectral letter, in words. */
export function variabilityDefault(letter: string | null): string | null {
	switch (letter) {
		case "O":
		case "B":
			return "Strong winds; slow pulsations possible";
		case "A":
		case "F":
			return "Low activity; some pulsate";
		case "G":
		case "K":
			return "Activity cycle of about 7–15 years; luminosity varies about 0.1 %";
		case "M":
			return "Frequent flares; young M dwarfs flare strongly for over 1 Gyr";
		default:
			return null;
	}
}

/** Radius, m, of a main-sequence star of mass `m` kg. */
export function modelRadius(m: number): number {
	return fitRadius(m / SOLAR_MASS) * SOLAR_RADIUS;
}

/** Luminosity, W, of a main-sequence star of mass `m` kg. */
export function modelLuminosity(m: number): number {
	return fitLuminosity(m / SOLAR_MASS) * SOLAR_LUMINOSITY;
}
