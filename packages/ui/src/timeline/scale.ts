// Days to pixels and back, zoom, and the choices that follow from the zoom: the engine's
// resolution and the date ticks' granularity. Pure, so it can be tested without a DOM.
import type { Granularity } from "@lorebat/protocol";

/** The height of a marker; markers closer than this are clustered. */
export const MARKER_PX = 12;
/** The least space between two date ticks. */
export const MIN_TICK_PX = 36;
/** The closest zoom: pixels per day. */
export const MAX_PX_PER_DAY = 48;

export interface View {
	/** The day at the top edge, fractional. */
	topDay: number;
	/** Pixels per day. */
	ppd: number;
}

export const dayToPx = (v: View, day: number): number => (day - v.topDay) * v.ppd;
export const pxToDay = (v: View, px: number): number => v.topDay + px / v.ppd;

/** The engine's resolution at a zoom: a power of two, so nearby zooms share a cached layout. */
export function resolutionFor(ppd: number): number {
	const days = MARKER_PX / ppd;
	return days <= 1 ? 1 : 2 ** Math.ceil(Math.log2(days));
}

export interface Nominal {
	meanYear: number;
	meanMonth: number;
	week: number;
}

/** The finest granularity whose ticks are at least MIN_TICK_PX apart. */
export function granularityFor(ppd: number, n: Nominal): Granularity {
	const fits = (days: number) => days * ppd >= MIN_TICK_PX;
	for (const step of [1, 2, 5]) if (fits(step)) return { unit: "day", step };
	if (n.week >= 5 && n.week < 10 && fits(n.week)) return { unit: "week", step: 1 };
	if (fits(10)) return { unit: "day", step: 10 };
	for (const step of [1, 2, 3, 6]) if (fits(step * n.meanMonth)) return { unit: "month", step };
	for (let step = 1; ; ) {
		if (fits(step * n.meanYear) || step >= 1e8) return { unit: "year", step };
		const digits = String(step)[0];
		step = digits === "2" ? (step / 2) * 5 : step * 2;
	}
}

/** The zoom limits: at most MAX_PX_PER_DAY, at least the whole span with a margin. */
export function zoomLimits(spanDays: number, heightPx: number): [number, number] {
	const min = heightPx / Math.max(1, spanDays * 1.2);
	return [Math.min(min, MAX_PX_PER_DAY), MAX_PX_PER_DAY];
}

/** Zooms by `factor`, keeping `anchorDay` at the same pixel. */
export function zoomAt(v: View, anchorDay: number, factor: number, limits: [number, number]): View {
	const ppd = Math.min(limits[1], Math.max(limits[0], v.ppd * factor));
	const px = (anchorDay - v.topDay) * v.ppd;
	return { ppd, topDay: anchorDay - px / ppd };
}

/** Keeps the view near the span: at most half a screen beyond either end. */
export function clampTop(v: View, span: { minDay: number; maxDay: number }, heightPx: number): View {
	const screen = heightPx / v.ppd;
	const lo = span.minDay - screen / 2;
	const hi = span.maxDay + 1 - screen / 2;
	return { ppd: v.ppd, topDay: Math.min(hi, Math.max(lo, v.topDay)) };
}

/** A view showing [from, to] with a margin. */
export function fit(from: number, to: number, heightPx: number, limits: [number, number]): View {
	const days = Math.max(30, (to - from) * 1.15);
	const ppd = Math.min(limits[1], Math.max(limits[0], heightPx / days));
	const center = (from + to + 1) / 2;
	return { ppd, topDay: center - heightPx / ppd / 2 };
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
