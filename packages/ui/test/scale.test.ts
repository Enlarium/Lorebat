import { describe, expect, it } from "vitest";
import { addRange, clampTop, fit, granularityFor, MAX_PX_PER_DAY, resolutionFor, zoomAt, zoomLimits } from "../src/timeline/scale.js";

const greg = { meanYear: 365.2425, meanMonth: 30.44, week: 7 };

describe("scale", () => {
	it("chooses a power-of-two resolution", () => {
		expect(resolutionFor(48)).toBe(1);
		expect(resolutionFor(12)).toBe(1);
		expect(resolutionFor(5)).toBe(4);
		expect(resolutionFor(0.01)).toBe(2048);
	});
	it("walks the granularity ladder", () => {
		expect(granularityFor(40, greg)).toEqual({ unit: "day", step: 1 });
		expect(granularityFor(10, greg)).toEqual({ unit: "day", step: 5 });
		expect(granularityFor(4, greg)).toEqual({ unit: "day", step: 10 });
		expect(granularityFor(6, greg)).toEqual({ unit: "week", step: 1 });
		expect(granularityFor(3, greg)).toEqual({ unit: "month", step: 1 });
		expect(granularityFor(1, greg)).toEqual({ unit: "month", step: 2 });
		expect(granularityFor(0.1, greg)).toEqual({ unit: "year", step: 1 });
		expect(granularityFor(0.05, greg)).toEqual({ unit: "year", step: 2 });
		expect(granularityFor(0.02, greg)).toEqual({ unit: "year", step: 5 });
		expect(granularityFor(0.0001, greg)).toEqual({ unit: "year", step: 1000 });
	});
	it("zooms around an anchor, within limits", () => {
		const v = zoomAt({ topDay: 0, ppd: 1 }, 100, 2, [0.1, MAX_PX_PER_DAY]);
		expect(v.ppd).toBe(2);
		expect((100 - v.topDay) * v.ppd).toBe(100);
		expect(zoomAt({ topDay: 0, ppd: 40 }, 0, 10, [0.1, MAX_PX_PER_DAY]).ppd).toBe(MAX_PX_PER_DAY);
		expect(zoomLimits(1000, 600)[0]).toBeCloseTo(0.5);
	});
	it("keeps the view near the span", () => {
		expect(clampTop({ topDay: -1e9, ppd: 1 }, { minDay: 0, maxDay: 1000 }, 100).topDay).toBe(-50);
		expect(clampTop({ topDay: 1e9, ppd: 1 }, { minDay: 0, maxDay: 1000 }, 100).topDay).toBe(951);
	});
	it("fits a range", () => {
		const v = fit(0, 1000, 1150, [0.01, 48]);
		expect(v.ppd).toBeCloseTo(1);
		expect(v.topDay + 1150 / v.ppd / 2).toBeCloseTo(500.5);
	});
	it("merges expanded ranges", () => {
		expect(addRange([[0, 5], [20, 30]], [4, 10])).toEqual([[0, 10], [20, 30]]);
		expect(addRange([], [1, 2])).toEqual([[1, 2]]);
	});
});
