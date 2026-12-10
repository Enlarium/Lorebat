import { describe, expect, it } from "vitest";
import { addRange, clampTop, counterGranularityFor, fit, granularityFor, hourStepFor, MAX_PX_PER_S, resolutionFor, zoomAt, zoomLimits } from "../src/timeline/scale.js";

const D = 86_400;
const greg = { day: D, meanYear: 365.2425 * D, meanMonth: 30.44 * D, week: 7 };
/** Pixels per second for `px` pixels per standard day. */
const perDay = (px: number) => px / D;

describe("scale", () => {
	it("chooses a power-of-two resolution in seconds", () => {
		expect(resolutionFor(12)).toBe(1);
		expect(resolutionFor(5)).toBe(4);
		expect(resolutionFor(perDay(12))).toBe(2 ** 17);
	});
	it("walks the granularity ladder", () => {
		expect(granularityFor(perDay(40), greg)).toEqual({ unit: "day", step: 1 });
		expect(granularityFor(perDay(10), greg)).toEqual({ unit: "day", step: 5 });
		expect(granularityFor(perDay(4), greg)).toEqual({ unit: "day", step: 10 });
		expect(granularityFor(perDay(6), greg)).toEqual({ unit: "week", step: 1 });
		expect(granularityFor(perDay(3), greg)).toEqual({ unit: "month", step: 1 });
		expect(granularityFor(perDay(1), greg)).toEqual({ unit: "month", step: 2 });
		expect(granularityFor(perDay(0.1), greg)).toEqual({ unit: "year", step: 1 });
		expect(granularityFor(perDay(0.05), greg)).toEqual({ unit: "year", step: 2 });
		expect(granularityFor(perDay(0.02), greg)).toEqual({ unit: "year", step: 5 });
		expect(granularityFor(perDay(0.0001), greg)).toEqual({ unit: "year", step: 1000 });
	});
	it("measures a calendar's ticks in its own days", () => {
		// The same zoom fits single days of 30 hours but not of 24.
		const thirty = { ...greg, day: 30 * 3600 };
		expect(granularityFor(perDay(32), greg)).toEqual({ unit: "day", step: 2 });
		expect(granularityFor(perDay(32), thirty)).toEqual({ unit: "day", step: 1 });
	});
	it("puts local hours between tall enough days", () => {
		expect(hourStepFor(perDay(40), D)).toBeNull();
		expect(hourStepFor(perDay(24 * 40), D)).toBe(1);
		expect(hourStepFor(perDay(24 * 20), D)).toBe(2);
	});
	it("ticks the counter at round SI steps", () => {
		expect(counterGranularityFor(perDay(40))).toEqual({ unit: "d", step: 1 });
		expect(counterGranularityFor(36 / 3600)).toEqual({ unit: "h", step: 1 });
	});
	it("zooms around an anchor, within limits", () => {
		const v = zoomAt({ top: 0, pps: 1e-3 }, 100_000, 2, [1e-6, MAX_PX_PER_S]);
		expect(v.pps).toBe(2e-3);
		expect((100_000 - v.top) * v.pps).toBeCloseTo(100);
		expect(zoomAt({ top: 0, pps: 0.5 }, 0, 10, [1e-6, MAX_PX_PER_S]).pps).toBe(MAX_PX_PER_S);
		expect(zoomLimits(1000 * D, 600)[0]).toBeCloseTo(perDay(0.5));
	});
	it("keeps the view near the span", () => {
		expect(clampTop({ top: -1e12, pps: perDay(1) }, { min: 0, max: 1000 * D - 1 }, 100).top).toBe(-50 * D);
		expect(clampTop({ top: 1e12, pps: perDay(1) }, { min: 0, max: 1000 * D - 1 }, 100).top).toBe(950 * D);
	});
	it("fits a range", () => {
		const v = fit(0, 1000 * D, 1150, [1e-9, MAX_PX_PER_S]);
		expect(v.pps).toBeCloseTo(perDay(1));
		expect(v.top + 1150 / v.pps / 2).toBeCloseTo(500 * D + 0.5);
	});
	it("merges expanded ranges", () => {
		expect(addRange([[0, 5], [20, 30]], [4, 10])).toEqual([[0, 10], [20, 30]]);
		expect(addRange([], [1, 2])).toEqual([[1, 2]]);
	});
});
