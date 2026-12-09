// Stars: docs/design/astronomy.md#stars.
//
// A main-sequence model driven by mass fills what isn't given; Stefan–Boltzmann ties radius,
// luminosity and temperature. SI in, SI out; null when an input is missing or out of range. The
// relations are simple fits, good for worldbuilding, not stellar evolution.
import type { CompositionDraft, Sourced } from "./types.js";
import { AU, decimalValue, G, JULIAN_YEAR_S, SIGMA, SOLAR_LUMINOSITY, SOLAR_MASS, SOLAR_RADIUS } from "./units.js";

const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);
const GYR = 1e9 * JULIAN_YEAR_S;
const DAY = 86_400;

/** Main-sequence luminosity, W, of a star of mass `m` kg. */
export function modelLuminosity(m: number): number | null {
	if (!ok(m) || !(m > 0)) return null;
	const M = m / SOLAR_MASS;
	const l = M < 0.43 ? 0.23 * M ** 2.3 : M < 2 ? M ** 4 : M < 55 ? 1.4 * M ** 3.5 : 32_000 * M;
	return l * SOLAR_LUMINOSITY;
}

/** Main-sequence radius, m, of a star of mass `m` kg. */
export function modelRadius(m: number): number | null {
	if (!ok(m) || !(m > 0)) return null;
	const M = m / SOLAR_MASS;
	return (M < 1 ? M ** 0.8 : M ** 0.57) * SOLAR_RADIUS;
}

/** L = 4π R² σ T⁴, solved for whichever of the three is null. */
export function stefanBoltzmann(R: number | null, L: number | null, T: number | null): { R: number | null; L: number | null; T: number | null } {
	if (R !== null && T !== null && L === null) return { R, T, L: 4 * Math.PI * R * R * SIGMA * T ** 4 };
	if (R !== null && L !== null && T === null) return { R, L, T: R > 0 && L > 0 ? (L / (4 * Math.PI * R * R * SIGMA)) ** 0.25 : null };
	if (L !== null && T !== null && R === null) return { L, T, R: L > 0 && T > 0 ? Math.sqrt(L / (4 * Math.PI * SIGMA * T ** 4)) : null };
	return { R, L, T };
}

/**
 * Radius, luminosity and temperature of a star: given values first, then Stefan–Boltzmann with two
 * of them, then the main-sequence model of the mass for what is still missing.
 */
export function starPhysics(mass: number | null, given: { R: number | null; L: number | null; T: number | null }): { R: Sourced | null; L: Sourced | null; T: Sourced | null } {
	const src = { R: given.R === null ? null : "given", L: given.L === null ? null : "given", T: given.T === null ? null : "given" } as Record<"R" | "L" | "T", Sourced["source"] | null>;
	let v = { ...given };
	const known = (["R", "L", "T"] as const).filter((k) => v[k] !== null).length;
	const m = mass !== null && mass > 0 ? mass : null;
	if (known < 2 && m !== null) {
		// The model supplies L, then R, until two are known; T given alone keeps T.
		if (v.L === null) {
			v.L = modelLuminosity(m);
			src.L = "model";
		}
		if ((["R", "L", "T"] as const).filter((k) => v[k] !== null).length < 2 && v.R === null) {
			v.R = modelRadius(m);
			src.R = "model";
		}
	}
	const filled = stefanBoltzmann(v.R, v.L, v.T);
	for (const k of ["R", "L", "T"] as const) if (v[k] === null && filled[k] !== null) src[k] = "derived";
	v = filled;
	const out = (k: "R" | "L" | "T"): Sourced | null => (v[k] !== null && ok(v[k]) && src[k] ? { value: v[k], source: src[k] } : null);
	return { R: out("R"), L: out("L"), T: out("T") };
}

/** Spectral classes by effective temperature: the lower bound of each, K, and its upper. */
const CLASSES: readonly { letter: string; lower: number; upper: number; color: string }[] = [
	{ letter: "O", lower: 30_000, upper: 60_000, color: "Blue" },
	{ letter: "B", lower: 10_000, upper: 30_000, color: "Blue-white" },
	{ letter: "A", lower: 7_500, upper: 10_000, color: "White" },
	{ letter: "F", lower: 6_000, upper: 7_500, color: "White" },
	{ letter: "G", lower: 5_200, upper: 6_000, color: "Yellow" },
	{ letter: "K", lower: 3_700, upper: 5_200, color: "Orange" },
	{ letter: "M", lower: 2_400, upper: 3_700, color: "Red" },
	{ letter: "L", lower: 1_300, upper: 2_400, color: "Dark red" },
	{ letter: "T", lower: 550, upper: 1_300, color: "Magenta" },
	{ letter: "Y", lower: 0, upper: 550, color: "Dark brown" },
];

/** Luminosity class from surface gravity, log g in cgs. */
export function luminosityClass(gravity: number | null): string | null {
	if (!ok(gravity) || !(gravity > 0)) return null;
	const logg = Math.log10(gravity * 100);
	return logg >= 7 ? "D" : logg >= 4 ? "V" : logg >= 3.5 ? "IV" : logg >= 2 ? "III" : logg >= 1 ? "II" : "I";
}

/** Spectral class and subtype from the effective temperature, such as F9.2, and the colour's name. */
export function spectralClass(T: number | null): { letter: string; subtype: number; colorName: string } | null {
	if (!ok(T) || !(T > 0)) return null;
	const c = CLASSES.find((x) => T >= x.lower) ?? CLASSES[CLASSES.length - 1]!;
	const sub = Math.max(0, Math.min(9.9, (10 * (c.upper - T)) / (c.upper - c.lower)));
	return { letter: c.letter, subtype: Math.floor(sub * 10 + 1e-9) / 10, colorName: c.color };
}

/** The full spectral type, such as "F9.2 V", or a white dwarf's "DA3.1"-style "D" and temperature index. */
export function spectralType(T: number | null, lumClass: string | null): string | null {
	const c = spectralClass(T);
	if (!c) return null;
	if (lumClass === "D") return `D${(50_400 / T!).toFixed(1)}`;
	const type = `${c.letter}${c.subtype.toFixed(1).replace(/\.0$/, "")}`;
	return lumClass ? `${type} ${lumClass}` : type;
}

/** A blackbody's colour as sRGB, #rrggbb (Tanner Helland's fit, 1000 to 40 000 K). */
export function blackbodyColor(T: number | null): string | null {
	if (!ok(T) || !(T > 0)) return null;
	const t = Math.max(1000, Math.min(40_000, T)) / 100;
	const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
	const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
	const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
	const hex = (x: number) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0");
	return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/** M_bol = 4.74 − 2.5 log₁₀(L / L☉). */
export function bolometricMagnitude(L: number | null): number | null {
	return ok(L) && L > 0 ? 4.74 - 2.5 * Math.log10(L / SOLAR_LUMINOSITY) : null;
}

/** Main-sequence lifetime, s: 10 Gyr × (M / M☉) / (L / L☉). */
export function mainSequenceLifetime(m: number | null, L: number | null): number | null {
	if (!ok(m) || !ok(L) || !(m > 0) || !(L > 0)) return null;
	return (10 * GYR * (m / SOLAR_MASS)) / (L / SOLAR_LUMINOSITY);
}

/** Generalized frost line, m: 4.85 √(L / L☉) au. */
export function frostLine(L: number | null): number | null {
	return ok(L) && L > 0 ? 4.85 * Math.sqrt(L / SOLAR_LUMINOSITY) * AU : null;
}

/** Solar Z/X (Asplund et al. 2009), primordial helium and the helium-to-metal enrichment ratio. */
export const SOLAR_ZX = 0.0181;
export const PRIMORDIAL_HELIUM = 0.2485;
export const HELIUM_ENRICHMENT = 1.5;

export type CompositionResult = { metallicity: Sourced; hydrogen: Sourced; helium: Sourced; metals: Sourced } | { error: string };

/**
 * X, Y, Z and [Fe/H] from at most two given: X + Y + Z = 1 and Z / X = (Z/X)☉ 10^[Fe/H]. With
 * fewer than two, helium follows Y = Y_p + (ΔY/ΔZ) Z; with none, [Fe/H] = 0.
 */
export function composition(c: CompositionDraft | undefined): CompositionResult {
	const given = {
		feh: c?.metallicity ? decimalValue(c.metallicity) : null,
		X: c?.hydrogen ? decimalValue(c.hydrogen) : null,
		Y: c?.helium ? decimalValue(c.helium) : null,
		Z: c?.metals ? decimalValue(c.metals) : null,
	};
	const count = Object.values(given).filter((v) => v !== null).length;
	if (count > 2) return { error: "Give at most two of [Fe/H], X, Y and Z; the others follow." };
	let { feh, X, Y, Z } = given;
	const ratio = (f: number) => SOLAR_ZX * 10 ** f;
	const k = HELIUM_ENRICHMENT;
	const Yp = PRIMORDIAL_HELIUM;
	if (count === 0) feh = 0;
	if (feh !== null && X !== null) {
		Z = ratio(feh) * X;
		Y = 1 - X - Z;
	} else if (feh !== null && Y !== null) {
		X = (1 - Y) / (1 + ratio(feh));
		Z = 1 - X - Y;
	} else if (feh !== null && Z !== null) {
		X = Z / ratio(feh);
		Y = 1 - X - Z;
	} else if (X !== null && Y !== null) Z = 1 - X - Y;
	else if (X !== null && Z !== null) Y = 1 - X - Z;
	else if (Y !== null && Z !== null) X = 1 - Y - Z;
	else if (feh !== null) {
		X = (1 - Yp) / (1 + ratio(feh) * (1 + k));
		Z = ratio(feh) * X;
		Y = 1 - X - Z;
	} else if (X !== null) {
		Z = (1 - Yp - X) / (1 + k);
		Y = 1 - X - Z;
	} else if (Y !== null) {
		Z = (Y - Yp) / k;
		X = 1 - Y - Z;
	} else if (Z !== null) {
		Y = Yp + k * Z;
		X = 1 - Y - Z;
	}
	const eps = 1e-12;
	if (X === null || Y === null || Z === null || [X, Y, Z].some((v) => v < -eps || v > 1 + eps) || !(X > 0)) {
		return { error: "The composition doesn't add up: X, Y and Z must each be from 0 to 1 and sum to 1." };
	}
	if (feh === null) {
		if (!(Z > 0)) return { error: "A star with no metals has no [Fe/H]." };
		feh = Math.log10(Z / X / SOLAR_ZX);
	}
	const s = (v: number, isGiven: boolean): Sourced => ({ value: Math.max(0, v), source: isGiven ? "given" : count === 2 ? "derived" : "model" });
	return {
		metallicity: { value: feh, source: given.feh !== null ? "given" : count === 2 ? "derived" : "model" },
		hydrogen: s(X, given.X !== null),
		helium: s(Y, given.Y !== null),
		metals: s(Z, given.Z !== null),
	};
}

/**
 * Convective turnover time, s (Wright et al. 2018), for 0.08 to 1.36 M☉; null outside, where a
 * star has no convective envelope to speak of or is no star.
 */
export function convectiveTurnover(m: number | null): number | null {
	if (!ok(m)) return null;
	const M = m / SOLAR_MASS;
	if (M < 0.08 || M > 1.36) return null;
	return 10 ** (2.33 - 1.5 * M + 0.31 * M * M) * DAY;
}

/** X-ray luminosity, W, from the rotation–activity relation (Wright et al. 2011). */
export function modelXray(L: number | null, rossby: number | null): number | null {
	if (!ok(L) || !ok(rossby) || !(L > 0) || !(rossby > 0)) return null;
	const sat = 10 ** -3.13;
	return L * (rossby <= 0.13 ? sat : sat * (rossby / 0.13) ** -2.7);
}

/** Mean surface magnetic field, T (Reiners et al. 2022). */
export function modelMagneticField(rossby: number | null): number | null {
	if (!ok(rossby) || !(rossby > 0)) return null;
	const gauss = rossby <= 0.13 ? 2050 * rossby ** -0.11 : 199 * rossby ** -1.26;
	return gauss * 1e-4;
}

const H = 6.62607015e-34;
const C = 299_792_458;
const KB = 1.380649e-23;

/** Share of a blackbody's power emitted below `lambda` m at temperature T. */
export function blackbodyFractionBelow(lambda: number, T: number): number {
	const x = (H * C) / (lambda * KB * T);
	if (x > 700) return 0;
	let sum = 0;
	for (let n = 1; n <= 200; n++) {
		const term = (Math.exp(-n * x) / n) * (x ** 3 + (3 * x * x) / n + (6 * x) / (n * n) + 6 / (n * n * n));
		sum += term;
		if (term < 1e-16 * sum) break;
	}
	return Math.min(1, (15 / Math.PI ** 4) * sum);
}

/** UV luminosity, W, of a blackbody: 10 to 400 nm. */
export function modelUv(L: number | null, T: number | null): number | null {
	if (!ok(L) || !ok(T) || !(L > 0) || !(T > 0)) return null;
	return L * (blackbodyFractionBelow(400e-9, T) - blackbodyFractionBelow(10e-9, T));
}

const SOLAR_MASS_LOSS = (2e-14 * SOLAR_MASS) / JULIAN_YEAR_S;
/** The Sun's rotation, for the model's own Sun as reference. */
const SUN_ROTATION = 25.38 * DAY;
/** Beyond this X-ray surface flux, W/m², winds stop growing with activity (Wood et al. 2005). */
const MAX_XRAY_FLUX = 800;

function xrayFlux(Lx: number, R: number): number {
	return Lx / (4 * Math.PI * R * R);
}

const SUN_XRAY_FLUX = xrayFlux(modelXray(SOLAR_LUMINOSITY, SUN_ROTATION / convectiveTurnover(SOLAR_MASS)!)!, SOLAR_RADIUS);

/** Stellar wind mass-loss rate, kg/s: Ṁ ∝ R² F_x^1.34, scaled to the Sun's (Wood et al. 2005). */
export function modelMassLoss(Lx: number | null, R: number | null): number | null {
	if (!ok(Lx) || !ok(R) || !(Lx > 0) || !(R > 0)) return null;
	const F = Math.min(xrayFlux(Lx, R), MAX_XRAY_FLUX);
	return SOLAR_MASS_LOSS * (R / SOLAR_RADIUS) ** 2 * (F / SUN_XRAY_FLUX) ** 1.34;
}

/** Surface gravity of a star, for its luminosity class. */
export function starGravity(m: number | null, R: number | null): number | null {
	return ok(m) && ok(R) && m > 0 && R > 0 ? (G * m) / (R * R) : null;
}
