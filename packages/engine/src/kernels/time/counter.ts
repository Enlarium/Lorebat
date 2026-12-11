// The counter: instants shown without a calendar, as a duration from t = 0 in SI units
// (docs/format/calendars/timeline.md#the-counter). Standard 86 400 s days and Julian years, so the counter
// belongs to no world.
import { FUTURE, HOUR, JULIAN_YEAR, MINUTE, PAST, STANDARD_DAY } from "./instant.js";

/** Below this many days the counter shows days and a time of day; from it, years. */
const DAY_LIMIT = 100_000;

const group = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const pad = (n: number): string => String(n).padStart(2, "0");
const MINUS = "−";

function decimal(n: number, digits: number): string {
	return n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** The magnitude of a duration, s, as the counter writes it: "1,234 d 04:05:06", "12,345.6 yr", "4.6 Gyr". */
export function formatDuration(seconds: number, withTime = true): string {
	const s = Math.abs(seconds);
	const days = Math.floor(s / STANDARD_DAY);
	if (days < DAY_LIMIT) {
		if (!withTime) return `${group(days)} d`;
		const rest = Math.floor(s - days * STANDARD_DAY);
		return `${group(days)} d ${pad(Math.floor(rest / HOUR))}:${pad(Math.floor((rest % HOUR) / MINUTE))}:${pad(rest % MINUTE)}`;
	}
	const years = s / JULIAN_YEAR;
	if (years < 1e6) return `${decimal(years, years < 1e4 ? 2 : 1)} yr`;
	if (years < 1e9) return `${decimal(years / 1e6, 3)} Myr`;
	return `${decimal(years / 1e9, 3)} Gyr`;
}

/** An instant on the counter: "t = 1,234 d 04:05:06", "t = −12.5 Myr", or Past and Future for the sentinels. */
export function formatCounter(t: number, withTime = true): string {
	if (t <= PAST) return "Past";
	if (t >= FUTURE) return "Future";
	return `t = ${t < 0 ? MINUS : ""}${formatDuration(t, withTime)}`;
}

const SI_PREFIXES: [string, number][] = [
	["Ps", 1e15],
	["Ts", 1e12],
	["Gs", 1e9],
	["Ms", 1e6],
	["ks", 1e3],
];

/**
 * An instant on the counter in SI seconds with metric prefixes, which belong to no world's day or
 * year: "t = 512 s", "t = 12.3456 Ms", "t = −4.2 Gs". Six significant digits; parseCounter reads it.
 */
export function formatSiCounter(t: number): string {
	if (t <= PAST) return "Past";
	if (t >= FUTURE) return "Future";
	const a = Math.abs(t);
	const sign = t < 0 ? MINUS : "";
	const [unit, size] = SI_PREFIXES.find(([, n]) => a >= n) ?? ["s", 1];
	const m = a / size;
	const digits = Math.max(0, 6 - String(Math.floor(m)).length);
	return `t = ${sign}${m.toLocaleString("en-US", { maximumFractionDigits: unit === "s" ? 0 : digits, minimumFractionDigits: 0, useGrouping: false })} ${unit}`;
}

/**
 * An instant as exact counter text, whatever its size: "t = 1,234 d 04:05:06", "t = −98,765,432 d
 * 00:00:00". parseCounter reads it back to the same second; for fields that hold a stored instant.
 */
export function exactCounter(t: number): string {
	if (t <= PAST) return "Past";
	if (t >= FUTURE) return "Future";
	const s = Math.abs(t);
	const days = Math.floor(s / STANDARD_DAY);
	const rest = s - days * STANDARD_DAY;
	return `t = ${t < 0 ? MINUS : ""}${group(days)} d ${pad(Math.floor(rest / HOUR))}:${pad(Math.floor((rest % HOUR) / MINUTE))}:${pad(rest % MINUTE)}`;
}

const UNITS: Record<string, number> = {
	s: 1,
	sec: 1,
	min: MINUTE,
	h: HOUR,
	d: STANDARD_DAY,
	day: STANDARD_DAY,
	days: STANDARD_DAY,
	yr: JULIAN_YEAR,
	y: JULIAN_YEAR,
	kyr: JULIAN_YEAR * 1e3,
	Myr: JULIAN_YEAR * 1e6,
	Gyr: JULIAN_YEAR * 1e9,
	ks: 1e3,
	Ms: 1e6,
	Gs: 1e9,
	Ts: 1e12,
	Ps: 1e15,
};

/**
 * Reads a counter value as typed: an optional "t =", a sign, then a number with a unit (s, ks, Ms,
 * Gs, Ts, Ps, min, h, d, yr, kyr, Myr, Gyr), optionally followed by a time of day "hh:mm[:ss]" after days. A bare
 * number is seconds. The instant, rounded down to a whole second, or null when it doesn't read.
 */
export function parseCounter(text: string): number | null {
	let s = text.trim().replace(/^t\s*=\s*/, "").replace(/−/g, "-").replace(/,/g, "");
	let sign = 1;
	if (s.startsWith("-")) {
		sign = -1;
		s = s.slice(1).trim();
	} else if (s.startsWith("+")) s = s.slice(1).trim();
	const m = /^(\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*([a-zA-Z]*)\s*(?:(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
	if (!m) return null;
	const unit = m[2] === "" ? "s" : m[2]!;
	const factor = UNITS[unit];
	if (factor === undefined) return null;
	let seconds = Number(m[1]) * factor;
	if (m[3] !== undefined) {
		if (factor !== STANDARD_DAY) return null;
		const h = Number(m[3]), mi = Number(m[4]), se = Number(m[5] ?? 0);
		if (h > 23 || mi > 59 || se > 59) return null;
		seconds += h * HOUR + mi * MINUTE + se;
	}
	const t = Math.floor(sign * seconds);
	return Number.isSafeInteger(t) && t > PAST && t < FUTURE ? t : null;
}

export type CounterUnit = "s" | "min" | "h" | "d" | "yr";

export interface CounterGranularity {
	unit: CounterUnit;
	/** A multiple of the unit: years may take any power-of-ten multiple of 1, 2 or 5. */
	step: number;
}

export interface CounterTick {
	t: number;
	label: string;
	major: boolean;
}

const UNIT_S: Record<CounterUnit, number> = { s: 1, min: MINUTE, h: HOUR, d: STANDARD_DAY, yr: JULIAN_YEAR };
const NICE = [1, 2, 5];

/** The finest granularity whose ticks are at least `minSeconds` apart. */
export function counterGranularity(minSeconds: number): CounterGranularity {
	const ladders: [CounterUnit, number[]][] = [
		["s", [1, 5, 15, 30]],
		["min", [1, 5, 15, 30]],
		["h", [1, 3, 6, 12]],
		["d", [1, 2, 5, 10, 20, 50, 100, 200]],
	];
	for (const [unit, steps] of ladders) for (const step of steps) if (step * UNIT_S[unit] >= minSeconds) return { unit, step };
	for (let p = 1; ; p *= 10) for (const n of NICE) if (n * p * JULIAN_YEAR >= minSeconds || n * p >= 1e15) return { unit: "yr", step: n * p };
}

function tickLabel(t: number, g: CounterGranularity, major: boolean): string {
	const sign = t < 0 ? MINUS : "";
	const a = Math.abs(t);
	if (g.unit === "yr") return `${sign}${formatDuration(a, false)}`;
	if (g.unit === "d" || major) return `${sign}${group(Math.floor(a / STANDARD_DAY))} d`;
	const rest = a % STANDARD_DAY;
	return g.unit === "s" ? `${pad(Math.floor(rest / HOUR))}:${pad(Math.floor((rest % HOUR) / MINUTE))}:${pad(rest % MINUTE)}` : `${pad(Math.floor(rest / HOUR))}:${pad(Math.floor((rest % HOUR) / MINUTE))}`;
}

/** Counter ticks from `from` to `to`, inclusive; null if there would be more than `limit`. */
export function counterTicks(from: number, to: number, g: CounterGranularity, limit = 5000): CounterTick[] | null {
	const size = UNIT_S[g.unit] * g.step;
	const out: CounterTick[] = [];
	if (!(from <= to) || !(size > 0)) return out;
	const first = Math.ceil(from / size);
	const last = Math.floor(to / size);
	if (last - first + 1 > limit) return null;
	// A major tick each ten steps, and each day for units below a day.
	const majorEvery = g.unit === "yr" || g.unit === "d" ? size * 10 : STANDARD_DAY;
	for (let i = first; i <= last; i++) {
		const t = i * size;
		const major = t % majorEvery === 0;
		out.push({ t, label: tickLabel(t, g, major), major });
	}
	return out;
}
