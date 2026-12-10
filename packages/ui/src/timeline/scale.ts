// Instants to pixels and back, zoom, and the choices that follow from the zoom: the engine's
// resolution and the ticks' granularity. Pure, so it can be tested without a DOM. Instants are SI
// seconds from t = 0 (docs/format/calendars.md#timeline-and-calendars).
import type { Granularity } from "@lorebat/protocol";
import { counterGranularity, type CounterGranularity } from "@lorebat/engine/calendar";

/** The height of a marker; markers closer than this are clustered. */
export const MARKER_PX = 12;
/** The least space between two ticks. */
export const MIN_TICK_PX = 36;
/** The closest zoom: pixels per second (48 px a minute). */
export const MAX_PX_PER_S = 48 / 60;

export interface View {
	/** The instant at the top edge, fractional. */
	top: number;
	/** Pixels per second. */
	pps: number;
}

export const tToPx = (v: View, t: number): number => (t - v.top) * v.pps;
export const pxToT = (v: View, px: number): number => v.top + px / v.pps;

/** The engine's resolution at a zoom, in seconds: a power of two, so nearby zooms share a cached layout. */
export function resolutionFor(pps: number): number {
	const seconds = MARKER_PX / pps;
	return seconds <= 1 ? 1 : 2 ** Math.min(52, Math.ceil(Math.log2(seconds)));
}

/** A calendar's nominal lengths, in seconds; `week` in days. */
export interface Nominal {
	day: number;
	meanYear: number;
	meanMonth: number;
	week: number;
}

/** The finest calendar granularity whose ticks are at least MIN_TICK_PX apart. */
export function granularityFor(pps: number, n: Nominal): Granularity {
	const fits = (seconds: number) => seconds * pps >= MIN_TICK_PX;
	for (const step of [1, 2, 5]) if (fits(step * n.day)) return { unit: "day", step };
	if (n.week >= 5 && n.week < 10 && fits(n.week * n.day)) return { unit: "week", step: 1 };
	if (fits(10 * n.day)) return { unit: "day", step: 10 };
	for (const step of [1, 2, 3, 6]) if (fits(step * n.meanMonth)) return { unit: "month", step };
	for (let step = 1; ; ) {
		if (fits(step * n.meanYear) || step >= 1e8) return { unit: "year", step };
		const digits = String(step)[0];
		step = digits === "2" ? (step / 2) * 5 : step * 2;
	}
}

/** The local-hour step that fits between a calendar's day ticks, or null when days are too close for hours. */
export function hourStepFor(pps: number, day: number): number | null {
	for (const step of [1, 2, 3, 6, 12]) if ((step * day * pps) / 24 >= MIN_TICK_PX) return step;
	return null;
}

/** The counter's granularity at a zoom. */
export function counterGranularityFor(pps: number): CounterGranularity {
	return counterGranularity(MIN_TICK_PX / pps);
}

/** The zoom limits: at most MAX_PX_PER_S, at least the whole span with a margin. */
export function zoomLimits(spanSeconds: number, heightPx: number): [number, number] {
	const min = heightPx / Math.max(1, spanSeconds * 1.2);
	return [Math.min(min, MAX_PX_PER_S), MAX_PX_PER_S];
}

/** Zooms by `factor`, keeping `anchor` at the same pixel. */
export function zoomAt(v: View, anchor: number, factor: number, limits: [number, number]): View {
	const pps = Math.min(limits[1], Math.max(limits[0], v.pps * factor));
	const px = (anchor - v.top) * v.pps;
	return { pps, top: anchor - px / pps };
}

/** Keeps the view near the span: at most half a screen beyond either end. */
export function clampTop(v: View, span: { min: number; max: number }, heightPx: number): View {
	const screen = heightPx / v.pps;
	const lo = span.min - screen / 2;
	const hi = span.max + 1 - screen / 2;
	return { pps: v.pps, top: Math.min(hi, Math.max(lo, v.top)) };
}

/** A view showing [from, to] with a margin, and at least a month. */
export function fit(from: number, to: number, heightPx: number, limits: [number, number]): View {
	const seconds = Math.max(30 * 86_400, (to - from) * 1.15);
	const pps = Math.min(limits[1], Math.max(limits[0], heightPx / seconds));
	const center = (from + to + 1) / 2;
	return { pps, top: center - heightPx / pps / 2 };
}

/** Merges [a, b] into sorted, non-overlapping ranges. */
export function addRange(ranges: [number, number][], r: [number, number]): [number, number][] {
	const all = [...ranges, r].sort((x, y) => x[0] - y[0]);
	const out: [number, number][] = [];
	for (const [a, b] of all) {
		const last = out[out.length - 1];
		if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
		else out.push([a, b]);
	}
	return out;
}
