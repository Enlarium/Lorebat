// Quantities and decimals: docs/format/quantities.md.
//
// A stored value is an exact decimal m × 10^e, with a unit for a quantity. Physics runs in SI
// doubles; the stored form is only read and, when the user types, written.

import type { Decimal, Quantity, QuantityUnit } from "./types.js";

export type { Decimal, Quantity };
export type Unit = QuantityUnit;
export type Dimension = "mass" | "length" | "time" | "luminosity" | "temperature" | "pressure" | "magneticField" | "massRate" | "density" | "acceleration" | "speed";

/** Newtonian constant of gravitation, CODATA 2018, m³ kg⁻¹ s⁻². */
export const G = 6.6743e-11;
/** Stefan–Boltzmann constant, W m⁻² K⁻⁴. */
export const SIGMA = 5.670374419e-8;
/** Speed of light, m/s. */
export const C = 299_792_458;
/** Boltzmann constant, J/K. */
export const BOLTZMANN = 1.380649e-23;
/** Avogadro constant, mol⁻¹. */
export const AVOGADRO = 6.02214076e23;
export const AU = 149_597_870_700;
export const SOLAR_LUMINOSITY = 3.828e26;
/** The Sun's effective temperature, K (IAU 2015). */
export const SOLAR_TEMPERATURE = 5772;
/** Absolute bolometric magnitude of the Sun (IAU 2015). */
export const SOLAR_BOLOMETRIC_MAGNITUDE = 4.74;
export const EARTH_DAY_S = 86_400;
export const JULIAN_YEAR_S = 31_557_600;
export const SOLAR_MASS = 1.98841e30;
export const SOLAR_RADIUS = 6.957e8;
export const JUPITER_MASS = 1.89812e27;
/** Jupiter's mean radius, m: what the giant-planet formulas are anchored to. */
export const JUPITER_MEAN_RADIUS = 6.9911e7;
/** The `jupiterRadius` unit, m: the IAU 2015 nominal equatorial radius (docs/format/quantities.md). */
export const JUPITER_RADIUS = 7.1492e7;
export const EARTH_MASS = 5.97217e24;
/** Earth's mean radius, m. */
export const EARTH_RADIUS = 6.371e6;
/** Molar gas constant, J mol⁻¹ K⁻¹. */
export const GAS_CONSTANT = 8.314462618;
/** Standard gravity, m/s². */
export const STANDARD_GRAVITY = 9.80665;

/**
 * Every unit, with its dimension and its SI factor. The factors are the format's definitions, so every client converts alike; masses are the IAU 2015 nominal GM values divided
 * by G. A unit with an `offset` is affine: SI = value × factor + offset (only °C). The bolometric
 * magnitude is logarithmic: L = L☉ × 10^((4.74 − value) / 2.5).
 */
export const UNITS: Readonly<Record<Unit, { dimension: Dimension; factor: number | "magnitude"; offset?: number; label: string }>> = {
	kg: { dimension: "mass", factor: 1, label: "kg" },
	earthMass: { dimension: "mass", factor: EARTH_MASS, label: "M⊕" },
	jupiterMass: { dimension: "mass", factor: JUPITER_MASS, label: "M♃" },
	solarMass: { dimension: "mass", factor: SOLAR_MASS, label: "M☉" },
	m: { dimension: "length", factor: 1, label: "m" },
	km: { dimension: "length", factor: 1000, label: "km" },
	earthRadius: { dimension: "length", factor: EARTH_RADIUS, label: "R⊕" },
	jupiterRadius: { dimension: "length", factor: JUPITER_RADIUS, label: "R♃" },
	solarRadius: { dimension: "length", factor: SOLAR_RADIUS, label: "R☉" },
	au: { dimension: "length", factor: AU, label: "au" },
	ms: { dimension: "time", factor: 0.001, label: "ms" },
	s: { dimension: "time", factor: 1, label: "s" },
	h: { dimension: "time", factor: 3600, label: "h" },
	earthDay: { dimension: "time", factor: EARTH_DAY_S, label: "Earth days" },
	julianYear: { dimension: "time", factor: JULIAN_YEAR_S, label: "years" },
	megayear: { dimension: "time", factor: 1e6 * JULIAN_YEAR_S, label: "Myr" },
	gigayear: { dimension: "time", factor: 1e9 * JULIAN_YEAR_S, label: "Gyr" },
	W: { dimension: "luminosity", factor: 1, label: "W" },
	solarLuminosity: { dimension: "luminosity", factor: SOLAR_LUMINOSITY, label: "L☉" },
	bolometricMagnitude: { dimension: "luminosity", factor: "magnitude", label: "M_bol" },
	K: { dimension: "temperature", factor: 1, label: "K" },
	celsius: { dimension: "temperature", factor: 1, offset: 273.15, label: "°C" },
	Pa: { dimension: "pressure", factor: 1, label: "Pa" },
	kPa: { dimension: "pressure", factor: 1000, label: "kPa" },
	bar: { dimension: "pressure", factor: 100_000, label: "bar" },
	atm: { dimension: "pressure", factor: 101_325, label: "atm" },
	gauss: { dimension: "magneticField", factor: 1e-4, label: "G" },
	tesla: { dimension: "magneticField", factor: 1, label: "T" },
	kgPerS: { dimension: "massRate", factor: 1, label: "kg/s" },
	solarMassPerYear: { dimension: "massRate", factor: SOLAR_MASS / JULIAN_YEAR_S, label: "M☉/yr" },
	kgPerM3: { dimension: "density", factor: 1, label: "kg/m³" },
	gPerCm3: { dimension: "density", factor: 1000, label: "g/cm³" },
	mPerS2: { dimension: "acceleration", factor: 1, label: "m/s²" },
	standardGravity: { dimension: "acceleration", factor: STANDARD_GRAVITY, label: "g" },
	mPerS: { dimension: "speed", factor: 1, label: "m/s" },
	kmPerS: { dimension: "speed", factor: 1000, label: "km/s" },
};

export function unitsOf(dimension: Dimension): Unit[] {
	return (Object.keys(UNITS) as Unit[]).filter((u) => UNITS[u].dimension === dimension);
}

export function isUnit(value: unknown): value is Unit {
	return typeof value === "string" && Object.hasOwn(UNITS, value);
}

/** The SI factor of a linear unit. Affine units also have an offset; the magnitude has none (1). */
export function unitFactor(unit: Unit): number {
	const f = UNITS[unit].factor;
	return f === "magnitude" ? 1 : f;
}

/** The value of a decimal as a double, correctly rounded. */
export function decimalValue(d: Decimal): number {
	return Number(`${d.m}e${d.e}`);
}

/** A quantity in SI units. */
export function toSI(q: Quantity): number {
	return valueToSI(decimalValue(q), q.unit);
}

/** A number in a unit, in SI units. */
export function valueToSI(value: number, unit: Unit): number {
	if (UNITS[unit].factor === "magnitude") return SOLAR_LUMINOSITY * 10 ** ((SOLAR_BOLOMETRIC_MAGNITUDE - value) / 2.5);
	return value * unitFactor(unit) + (UNITS[unit].offset ?? 0);
}

/** An SI value expressed in a unit. */
export function fromSI(value: number, unit: Unit): number {
	if (UNITS[unit].factor === "magnitude") return SOLAR_BOLOMETRIC_MAGNITUDE - 2.5 * Math.log10(value / SOLAR_LUMINOSITY);
	return (value - (UNITS[unit].offset ?? 0)) / unitFactor(unit);
}

/**
 * Parses typed text into an exact decimal: "1.989e30", "-0.0167", "365.25", "6 371". The digits
 * are kept as typed, so "1.50" is { m: 150, e: -2 }. Null if it isn't a number, or its digits
 * don't fit a safe integer.
 */
export function parseDecimal(text: string): Decimal | null {
	const t = text.replace(/[\s_  ]/g, "").replace(/×10\^?/i, "e").replace(/\*10\^/, "e");
	const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(t);
	if (!match) return null;
	const [, sign, int = "", frac = "", exp] = match;
	if (int === "" && frac === "") return null;
	const digits = (int + frac).replace(/^0+(?=\d)/, "");
	const m = Number(digits);
	if (!Number.isSafeInteger(m)) return null;
	let e = (exp === undefined ? 0 : Number(exp)) - frac.length;
	if (m === 0) e = 0;
	if (!Number.isSafeInteger(e)) return null;
	return { m: sign === "-" ? -m : m, e };
}

/**
 * The shortest decimal of at most `digits` significant digits closest to a double, for
 * writing a computed value (the user's typed values never pass through here).
 */
export function toDecimal(value: number, digits = 12): Decimal | null {
	if (!Number.isFinite(value)) return null;
	if (value === 0) return { m: 0, e: 0 };
	const [mant = "0", exp = "0"] = value.toExponential(Math.max(0, Math.min(15, digits) - 1)).split("e");
	const [ip = "0", fp = ""] = mant.replace("-", "").split(".");
	const trimmed = fp.replace(/0+$/, "");
	const m = Number(ip + trimmed) * (value < 0 ? -1 : 1);
	return { m, e: Number(exp) - trimmed.length };
}

/**
 * Formats a decimal for display: plain digits while the number stays short, otherwise
 * scientific with a × 10 superscript-free form ("1.989e30"). Exact: no rounding.
 */
export function formatDecimal(d: Decimal): string {
	const neg = d.m < 0;
	const digits = String(Math.abs(d.m));
	const point = digits.length + d.e; // position of the decimal point within the digits
	let out: string;
	if (d.m === 0) out = "0";
	else if (d.e >= 0 && point <= 15) out = digits + "0".repeat(d.e);
	else if (d.e < 0 && point > 0) out = `${digits.slice(0, point)}.${digits.slice(point)}`;
	else if (d.e < 0 && point > -5) out = `0.${"0".repeat(-point)}${digits}`;
	else {
		const mant = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
		out = `${mant}e${point - 1}`;
	}
	return neg ? `-${out}` : out;
}

/** Formats a double to `digits` significant digits, plain or scientific as fits. */
export function formatNumber(value: number, digits = 6): string {
	const d = toDecimal(value, digits);
	return d ? formatDecimal(d) : "—";
}
