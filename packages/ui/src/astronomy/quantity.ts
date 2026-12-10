// Typing and showing physical values (docs/format/specification.md#quantities). Pure, so it is
// tested without a DOM. Durations are SI; "days" here are Earth days of 86 400 s, never a world's
// own day (each calendar has its own: docs/format/calendars.md#timeline-and-calendars).
import type { Decimal, Quantity, QuantityUnit } from "@lorebat/protocol";
import { AU, formatDecimal, formatNumber, fromSI, parseDecimal, toDecimal, unitFactor, unitsOf, UNITS, valueToSI, type Dimension } from "@lorebat/engine/orbits";

export { formatDecimal, formatNumber, parseDecimal, unitsOf, UNITS, type Dimension };

/** What the user has typed for a quantity: text and a unit. Empty text means "not given". */
export interface QuantityText {
	text: string;
	unit: QuantityUnit;
}

/** What the user has typed for a dimensionless share: stored as a fraction, typed as one or in percent. */
export interface FractionText {
	text: string;
	unit: "fraction" | "percent";
}

export function quantityText(q: Quantity | undefined, fallback: QuantityUnit): QuantityText {
	return q ? { text: formatDecimal(q), unit: q.unit } : { text: "", unit: fallback };
}

/** A stored fraction as text in percent (or as a fraction), exactly. */
export function fractionText(d: Decimal | undefined, unit: FractionText["unit"] = "percent"): FractionText {
	return { text: d ? formatDecimal(unit === "percent" ? { m: d.m, e: d.e + 2 } : d) : "", unit };
}

export type Parsed<T> = { ok: true; value: T | undefined } | { ok: false; message: string };

/** A typed quantity, undefined when empty. Physical quantities are positive (in kelvin, for a temperature). */
export function parseQuantity(t: QuantityText, label: string): Parsed<Quantity> {
	if (t.text.trim() === "") return { ok: true, value: undefined };
	const d = parseDecimal(t.text.replace(/^−/, "-"));
	if (!d) return { ok: false, message: `${label}: type a number, such as 5.97e24.` };
	if (d.e < -60 || d.e > 60) return { ok: false, message: `${label} is out of range.` };
	if (UNITS[t.unit].offset !== undefined) {
		if (!(valueToSI(Number(`${d.m}e${d.e}`), t.unit) > 0)) return { ok: false, message: `${label} must be above absolute zero.` };
	} else if (d.m <= 0) return { ok: false, message: `${label} must be above zero.` };
	return { ok: true, value: { m: d.m, e: d.e, unit: t.unit } };
}

/** A typed dimensionless decimal, undefined when empty, optionally within bounds. */
export function parseDecimalField(text: string, label: string, min = -Infinity, max = Infinity, maxExclusive = false): Parsed<Decimal> {
	if (text.trim() === "") return { ok: true, value: undefined };
	const d = parseDecimal(text.replace(/^−/, "-"));
	if (!d || d.e < -30 || d.e > 30) return { ok: false, message: `${label}: type a number.` };
	const v = Number(`${d.m}e${d.e}`);
	if (v < min || v > max || (maxExclusive && v === max)) return { ok: false, message: `${label} must be from ${min} to ${maxExclusive ? "below " : ""}${max}.` };
	return { ok: true, value: d };
}

/** A typed share, stored as a fraction from 0 to 1; undefined when empty. */
export function parseFraction(t: FractionText, label: string, maxExclusive = false): Parsed<Decimal> {
	const r = parseDecimalField(t.text, label, 0, t.unit === "percent" ? 100 : 1, maxExclusive);
	if (!r.ok) return t.unit === "percent" ? { ok: false, message: r.message.replace(/to (below )?100\.$/, "to $1100 %.") } : r;
	if (!r.value || t.unit === "fraction") return r;
	if (r.value.m === 0) return r;
	// Percent to a fraction, without the zeros the shift leaves: 30 % is 0.3, not 0.30.
	let { m, e } = r.value;
	e -= 2;
	while (m % 10 === 0 && e < 30) {
		m /= 10;
		e++;
	}
	return { ok: true, value: e < -30 ? r.value : { m, e } };
}

/** Significant digits of typed text, at least `min`. */
function typedDigits(d: Decimal, min: number): number {
	return Math.max(min, String(Math.abs(d.m)).replace(/0+$/, "").length);
}

/**
 * Typed text converted to another unit. Keeps as many significant digits as were typed (at least
 * 6), but a conversion exact within 15 digits stays exact: 1 au is 149597870.7 km. Empty or
 * invalid text is kept as it is.
 */
export function convertText(t: QuantityText, to: QuantityUnit): string {
	const d = parseDecimal(t.text.replace(/^−/, "-"));
	if (!d || t.unit === to) return t.text;
	const value = fromSI(valueToSI(Number(`${d.m}e${d.e}`), t.unit), to);
	return numberText(value, typedDigits(d, 6));
}

/** A share's text in the other notation: exact, by moving the decimal point. */
export function convertFraction(t: FractionText, to: FractionText["unit"]): string {
	const d = parseDecimal(t.text.replace(/^−/, "-"));
	if (!d || t.unit === to) return t.text;
	return formatDecimal({ m: d.m, e: d.m === 0 ? 0 : d.e + (to === "percent" ? 2 : -2) });
}

/**
 * A number as typed text: exact when it ends within 12 significant digits (a conversion by an
 * exact factor, 1 au to 149597870.7 km), else rounded to `digits`.
 */
function numberText(value: number, digits: number): string {
	const exact = toDecimal(value, 15);
	if (!exact) return "";
	if (String(Math.abs(exact.m)).length <= Math.max(12, digits)) return formatDecimal(exact);
	const d = toDecimal(value, digits);
	return d ? formatDecimal(d) : "";
}

/** An SI value expressed in a unit, rounded to `digits` significant digits, as typed text. */
export function siToText(value: number | null, unit: QuantityUnit, digits = 6): string {
	if (value === null || !Number.isFinite(value)) return "";
	const d = toDecimal(fromSI(value, unit), digits);
	return d ? formatDecimal(d) : "";
}

/** A fraction as text in a share's notation, rounded. */
export function fractionToText(value: number | null, unit: FractionText["unit"], digits = 6): string {
	if (value === null || !Number.isFinite(value)) return "";
	const d = toDecimal(unit === "percent" ? value * 100 : value, digits);
	return d ? formatDecimal(d) : "";
}

const SUPERSCRIPT: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

/** A number to `digits` significant digits: plain while short, otherwise "1.67164 × 10⁸". */
export function formatSci(value: number, digits = 6): string {
	if (!Number.isFinite(value)) return "—";
	const a = Math.abs(value);
	if (a === 0 || (a >= 1e-3 && a < 1e7)) return formatNumber(value, digits);
	const [mant = "0", exp = "0"] = value.toExponential(digits - 1).split("e");
	const m = mant.includes(".") ? mant.replace(/0+$/, "").replace(/\.$/, "") : mant;
	const e = String(Number(exp)).replace(/./g, (c) => SUPERSCRIPT[c] ?? c);
	return `${m} × 10${e}`;
}

/** A duration as hours, minutes and seconds: "23 h 56 min 40.5 s". */
export function formatHms(seconds: number): string {
	const total = Math.round(seconds * 10) / 10;
	const h = Math.floor(total / 3600);
	const m = Math.floor((total - h * 3600) / 60);
	const s = Math.round((total - h * 3600 - m * 60) * 10) / 10;
	return [h > 0 ? `${h} h` : "", m > 0 ? `${m} min` : "", s > 0 || (h === 0 && m === 0) ? `${s} s` : ""].filter(Boolean).join(" ");
}

export type Shown = Dimension | "radius" | "speed" | "acceleration" | "density" | "flux" | "climate" | "angularMomentum";

/** A readable SI value, in a unit fit for its size and, where it helps, a familiar one beside it. */
export function showValue(value: number | null, dimension: Shown): string {
	if (value === null || !Number.isFinite(value)) return "—";
	const n = (x: number, d = 6) => formatSci(x, d);
	const f = (u: QuantityUnit) => unitFactor(u);
	switch (dimension) {
		case "mass": {
			const rel = (["solarMass", "jupiterMass", "earthMass"] as const).find((u) => value >= 0.01 * f(u)) ?? (value >= 1e-6 * f("earthMass") ? "earthMass" : null);
			return rel ? `${n(value)} kg (${n(value / f(rel))} ${UNITS[rel].label})` : `${n(value)} kg`;
		}
		case "radius": {
			const rel = value >= 2 * f("jupiterRadius") ? "solarRadius" : value >= 0.5 * f("jupiterRadius") ? "jupiterRadius" : "earthRadius";
			return `${n(value / 1000)} km (${n(value / f(rel))} ${UNITS[rel].label})`;
		}
		case "length":
			if (value >= 0.01 * AU) return `${n(value / 1000)} km (${n(value / AU)} au)`;
			return `${n(value / 1000)} km`;
		case "time": {
			const years = value / f("julianYear");
			if (years >= 1e8) return `${n(years / 1e9)} billion years`;
			if (years >= 1e5) return `${n(years / 1e6)} million years`;
			const days = value / f("earthDay");
			if (years >= 30) return `${n(years)} years`;
			if (days >= 2) return `${n(days, 7)} Earth days`;
			const hms = formatHms(value);
			return /^\d+ h$/.test(hms) ? hms : `${n(value / 3600)} h (${hms})`;
		}
		case "angularMomentum":
			return `${n(value, 4)} kg·m²/s`;
		case "luminosity":
			return `${n(value)} W (${n(value / f("solarLuminosity"))} L☉)`;
		case "temperature":
			return `${n(value)} K`;
		case "climate":
			return `${n(value - 273.15, 4)} °C (${n(value)} K)`;
		case "pressure":
			return `${n(value / 1000)} kPa (${n(value / f("atm"))} atm)`;
		case "magneticField":
			return `${n(value / f("gauss"), 4)} G`;
		case "massRate":
			return `${n(value, 4)} kg/s (${n(value / f("solarMassPerYear"), 4)} M☉/yr)`;
		case "speed":
			return value >= 1000 ? `${n(value / 1000)} km/s` : `${n(value)} m/s`;
		case "acceleration":
			return `${n(value)} m/s² (${n(value / 9.80665)} g)`;
		case "density":
			return `${n(value / 1000)} g/cm³`;
		case "flux":
			return `${n(value)} W/m²`;
	}
}

/** A short form for tables and labels: one unit, the one fit for the value's size. */
export function showShort(value: number | null, dimension: Shown): string {
	if (value === null || !Number.isFinite(value)) return "—";
	const n = (x: number) => formatSci(x, 5);
	switch (dimension) {
		case "mass": {
			const rel = (["solarMass", "jupiterMass", "earthMass"] as const).find((u) => value >= 0.01 * unitFactor(u));
			return rel ? `${n(value / unitFactor(rel))} ${UNITS[rel].label}` : `${n(value)} kg`;
		}
		case "length":
			return value >= 0.01 * AU ? `${n(value / AU)} au` : `${n(value / 1000)} km`;
		case "time": {
			const days = value / unitFactor("earthDay");
			if (days >= 2) return `${formatSci(days, 7)} d`;
			return `${formatSci(value / 3600, 6)} h`;
		}
		default:
			return showValue(value, dimension);
	}
}
