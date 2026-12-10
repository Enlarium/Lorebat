// Terrestrial bodies: docs/design/astronomy.md#terrestrial-bodies.
//
// Radius from composition (Fortney, Marley & Barnes 2007), the atmosphere, the gray-atmosphere
// greenhouse, liquid water and tidal heating. SI in and out unless a function says otherwise;
// null when an input is missing or out of range.
import type { CompositionLabel } from "./types.js";
import { BOLTZMANN, EARTH_MASS, EARTH_RADIUS, G, GAS_CONSTANT } from "./units.js";

const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);
const log10M = (m: number) => Math.log10(m / EARTH_MASS);

/** Fortney's dry fit as α x² + β x + γ in Earth radii, x = log₁₀ M: coefficients for a core mass fraction. */
function dryCoefficients(cmf: number): [number, number, number] {
	const rmf = 1 - cmf;
	return [0.0592 * rmf + 0.0975, 0.2337 * rmf + 0.4938, 0.3102 * rmf + 0.7932];
}

/** Fortney's ice–rock fit, coefficients for a water mass fraction. */
function wetCoefficients(w: number): [number, number, number] {
	return [0.0912 * w + 0.1603, 0.333 * w + 0.7387, 0.4639 * w + 1.1193];
}

const quadratic = ([a, b, c]: [number, number, number], x: number) => a * x * x + b * x + c;

/** Radius, m, of a dry body of mass `m` kg and core mass fraction `cmf`. */
export function dryRadius(m: number | null, cmf: number | null): number | null {
	if (!ok(m) || !ok(cmf) || !(m > 0)) return null;
	return quadratic(dryCoefficients(cmf), log10M(m)) * EARTH_RADIUS;
}

/** Radius, m, of a water-rich body of mass `m` kg and water mass fraction `w`. */
export function wetRadius(m: number | null, w: number | null): number | null {
	if (!ok(m) || !ok(w) || !(m > 0)) return null;
	return quadratic(wetCoefficients(w), log10M(m)) * EARTH_RADIUS;
}

/** The core mass fraction a dry body of mass `m` and radius `r` needs: the dry fit inverted. Not clamped. */
export function coreMassFractionOf(m: number | null, r: number | null): number | null {
	if (!ok(m) || !ok(r) || !(m > 0) || !(r > 0)) return null;
	const x = log10M(m);
	return 1 - (r / EARTH_RADIUS - (0.0975 * x * x + 0.4938 * x + 0.7932)) / (0.0592 * x * x + 0.2337 * x + 0.3102);
}

/** The water mass fraction a body of mass `m` and radius `r` needs: the wet fit inverted. Not clamped. */
export function waterFractionOf(m: number | null, r: number | null): number | null {
	if (!ok(m) || !ok(r) || !(m > 0) || !(r > 0)) return null;
	const x = log10M(m);
	return (r / EARTH_RADIUS - (0.1603 * x * x + 0.7387 * x + 1.1193)) / (0.0912 * x * x + 0.333 * x + 0.4639);
}

/** Mass, kg, from a radius and the fit's coefficients: the larger root of α x² + β x + (γ − R) = 0. */
function massFromRadius([a, b, c]: [number, number, number], r: number): number | null {
	const disc = b * b - 4 * a * (c - r / EARTH_RADIUS);
	if (!(disc >= 0)) return null;
	return 10 ** ((-b + Math.sqrt(disc)) / (2 * a)) * EARTH_MASS;
}

/** Mass, kg, of a dry body of radius `r` and core mass fraction `cmf`. */
export function dryMass(r: number | null, cmf: number | null): number | null {
	return ok(r) && ok(cmf) && r > 0 ? massFromRadius(dryCoefficients(cmf), r) : null;
}

/** Mass, kg, of a water-rich body of radius `r` and water mass fraction `w`. */
export function wetMass(r: number | null, w: number | null): number | null {
	return ok(r) && ok(w) && r > 0 ? massFromRadius(wetCoefficients(w), r) : null;
}

/** The masses Fortney's fits are valid over, Earth masses. */
export const FORTNEY_RANGE: readonly [number, number] = [0.01, 1000];

/** Iron (CMF > 0.6), icy (W > 0.1 and frozen), ocean (W > 0 with liquid surface water), else rocky. */
export function compositionLabel(cmf: number | null, w: number, surfaceTemperature: number | null, liquidWater: boolean | null): CompositionLabel {
	if (ok(cmf) && cmf > 0.6) return "iron";
	if (w > 0.1 && ok(surfaceTemperature) && surfaceTemperature < 273.15) return "icy";
	if (w > 0 && liquidWater) return "ocean";
	return "rocky";
}

/** Default moment of inertia factor: 0.4 − 0.24 CMF (Earth 0.33). */
export function terrestrialInertia(cmf: number | null): number {
	return 0.4 - 0.24 * (ok(cmf) ? Math.max(0, Math.min(1, cmf)) : 0.32);
}

/** Tropics and polar circles, degrees of latitude, from the axial tilt in degrees; above 90° counts as 180° − tilt. */
export function climateZones(tilt: number | null): { tropics: number; polarCircles: number } | null {
	if (!ok(tilt) || tilt < 0 || tilt > 180) return null;
	const obliquity = tilt > 90 ? 180 - tilt : tilt;
	return { tropics: obliquity, polarCircles: 90 - obliquity };
}

/** Molar masses, kg/mol, of the gases an atmosphere can name by id. */
export const GASES: Readonly<Record<string, { label: string; molarMass: number }>> = {
	N2: { label: "Nitrogen", molarMass: 0.02801 },
	O2: { label: "Oxygen", molarMass: 0.032 },
	Ar: { label: "Argon", molarMass: 0.03995 },
	CO2: { label: "Carbon dioxide", molarMass: 0.04401 },
	H2O: { label: "Water vapour", molarMass: 0.01802 },
	CH4: { label: "Methane", molarMass: 0.01604 },
	H2: { label: "Hydrogen", molarMass: 0.002016 },
	He: { label: "Helium", molarMass: 0.004003 },
	Ne: { label: "Neon", molarMass: 0.02018 },
	Kr: { label: "Krypton", molarMass: 0.083798 },
	Xe: { label: "Xenon", molarMass: 0.131293 },
	CO: { label: "Carbon monoxide", molarMass: 0.02801 },
	SO2: { label: "Sulfur dioxide", molarMass: 0.06407 },
	NH3: { label: "Ammonia", molarMass: 0.01703 },
	O3: { label: "Ozone", molarMass: 0.047997 },
	N2O: { label: "Nitrous oxide", molarMass: 0.044013 },
	H2S: { label: "Hydrogen sulfide", molarMass: 0.03408 },
	NO2: { label: "Nitrogen dioxide", molarMass: 0.046006 },
};

/** A giant's default atmosphere: H₂ 86 %, He 13.6 %, traces of CH₄, NH₃ and H₂O. */
export const GIANT_ATMOSPHERE: readonly { gas: string; fraction: number }[] = [
	{ gas: "H2", fraction: 0.86 },
	{ gas: "He", fraction: 0.136 },
	{ gas: "CH4", fraction: 0.003 },
	{ gas: "NH3", fraction: 0.0007 },
	{ gas: "H2O", fraction: 0.0003 },
];

/** Mean molar mass, kg/mol: Σ x μ over the shares, or null when one isn't known. */
export function meanMolarMass(gases: readonly { fraction: number; molarMass: number | null }[]): number | null {
	let total = 0, sum = 0;
	for (const g of gases) {
		if (g.molarMass === null || !(g.molarMass > 0)) return null;
		total += g.fraction;
		sum += g.fraction * g.molarMass;
	}
	return total > 0 ? sum / total : null;
}

/** Surface air density ρ = P μ / R T, kg/m³. */
export function airDensity(P: number | null, mu: number | null, T: number | null): number | null {
	return ok(P) && ok(mu) && ok(T) && P > 0 && mu > 0 && T > 0 ? (P * mu) / (GAS_CONSTANT * T) : null;
}

/** Scale height H = R T / μ g, m. */
export function scaleHeight(mu: number | null, T: number | null, g: number | null): number | null {
	return ok(mu) && ok(T) && ok(g) && mu > 0 && T > 0 && g > 0 ? (GAS_CONSTANT * T) / (mu * g) : null;
}

/** Mean thermal speed of a molecule of molar mass `mu` kg/mol at T K, m/s. */
export function thermalSpeed(mu: number, T: number): number {
	const m = mu / 6.02214076e23;
	return Math.sqrt((8 * BOLTZMANN * T) / (Math.PI * m));
}

/** Whether a gas stays for billions of years: its mean thermal speed at the exobase is below a sixth of escape velocity. */
export function retained(mu: number | null, exobase: number | null, vEscape: number | null): boolean | null {
	if (!ok(mu) || !ok(exobase) || !ok(vEscape) || !(mu > 0) || !(exobase > 0) || !(vEscape > 0)) return null;
	return thermalSpeed(mu, exobase) < vEscape / 6;
}

/** The greenhouse group: τ, T_s, ΔT and φ = T_s / T_eq from any one of them (Eddington gray atmosphere). */
export function greenhouse(input: { opticalDepth?: number; surfaceTemperature?: number; warming?: number; greenhouseFactor?: number }, Teq: number | null): { opticalDepth: number | null; surfaceTemperature: number | null; warming: number | null; greenhouseFactor: number | null } | { error: string } {
	let phi: number | null = null;
	if (input.opticalDepth !== undefined) {
		if (!(input.opticalDepth >= 0)) return { error: "An optical depth can't be negative." };
		phi = (1 + 0.75 * input.opticalDepth) ** 0.25;
	} else if (input.greenhouseFactor !== undefined) phi = input.greenhouseFactor;
	else if (input.surfaceTemperature !== undefined) phi = ok(Teq) && Teq > 0 ? input.surfaceTemperature / Teq : null;
	else if (input.warming !== undefined) phi = ok(Teq) && Teq > 0 ? (Teq + input.warming) / Teq : null;
	if (phi !== null && !(phi >= 1 - 1e-12)) return { error: "The surface would be colder than the equilibrium temperature, which needs a negative optical depth." };
	if (phi === null) return { opticalDepth: null, surfaceTemperature: input.surfaceTemperature ?? null, warming: input.warming ?? null, greenhouseFactor: null };
	phi = Math.max(1, phi);
	const Ts = ok(Teq) ? phi * Teq : (input.surfaceTemperature ?? null);
	return { opticalDepth: (4 / 3) * (phi ** 4 - 1), surfaceTemperature: Ts, warming: ok(Teq) && Ts !== null ? Ts - Teq : (input.warming ?? null), greenhouseFactor: phi };
}

/** Water's triple-point pressure, Pa, and critical temperature, K. */
export const TRIPLE_POINT_PRESSURE = 611.7;
export const CRITICAL_TEMPERATURE = 647;
const VAPORIZATION_ENTHALPY = 40_660;

/** Water's boiling point at a pressure, K (Clausius–Clapeyron from 373.15 K at 1 atm), capped at the critical point. */
export function boilingPoint(P: number | null): number | null {
	if (!ok(P) || !(P > 0)) return null;
	const inv = 1 / 373.15 - (GAS_CONSTANT * Math.log(P / 101_325)) / VAPORIZATION_ENTHALPY;
	return inv > 0 ? Math.min(CRITICAL_TEMPERATURE, 1 / inv) : CRITICAL_TEMPERATURE;
}

/** Whether liquid water is possible: above the triple-point pressure, between freezing and boiling. */
export function liquidWater(P: number | null, Ts: number | null): boolean | null {
	if (!ok(P) || !ok(Ts)) return null;
	if (!(P > TRIPLE_POINT_PRESSURE)) return false;
	const boil = boilingPoint(P)!;
	return Ts > 273.15 && Ts < boil;
}

/**
 * Tidal heating of a synchronously rotating satellite of radius `r` on an orbit (a, e) of period
 * `T` around mass `M`, W (Peale, Cassen & Reynolds 1979).
 */
export function tidalHeating(k2Q: number | null, M: number | null, r: number | null, a: number | null, e: number | null, T: number | null): number | null {
	if (![k2Q, M, r, a, e, T].every(ok) || !(k2Q! > 0) || !(M! > 0) || !(r! > 0) || !(a! > 0) || !(e! > 0) || !(T! > 0)) return null;
	const n = (2 * Math.PI) / T!;
	return 10.5 * k2Q! * ((G * M! * M! * r! ** 5 * n * e! * e!) / a! ** 6);
}

/** Default k₂/Q of a satellite: 0.003 for rock and for ice over an ocean. */
export const DEFAULT_TIDAL_RESPONSE = 0.003;
/** A tidal surface flux above this, W/m², makes a body tidally heated. */
export const TIDALLY_HEATED_FLUX = 0.04;
