import { describe, expect, it } from "vitest";
import { clusterPoints, intersects, mergeRanges, packColumns } from "../src/kernels/intervals/index.js";
import { FUTURE, PAST } from "../src/kernels/timepoint/index.js";

const f = (xs: number[]) => Float64Array.from(xs);

function cluster(lo: number[], hi: number[], resolution: number, minSize = 2, expanded: [number, number][] = []): number[] {
	const out = new Int32Array(lo.length);
	clusterPoints(f(lo), f(hi), lo.length, resolution, minSize, mergeRanges(expanded), out);
	return [...out];
}

function pack(lo: number[], hi: number[], pad: number): number[] {
	const out = new Int32Array(lo.length);
	packColumns(f(lo), f(hi), lo.length, pad, out);
	return [...out];
}

describe("clusterPoints", () => {
	it("chains markers closer than the resolution", () => {
		expect(cluster([100, 101, 103, 200], [100, 101, 103, 200], 5)).toEqual([0, 0, 0, -1]);
	});
	it("does not chain markers exactly the resolution apart", () => {
		expect(cluster([100, 105, 110], [100, 105, 110], 5)).toEqual([-1, -1, -1]);
		expect(cluster([100, 104], [100, 104], 5)).toEqual([0, 0]);
	});
	it("needs minSize members", () => {
		expect(cluster([100, 101, 103], [100, 101, 103], 5, 4)).toEqual([-1, -1, -1]);
	});
	it("never clusters spans as long as the resolution, or indeterminate items", () => {
		expect(cluster([100, 101, 102], [100, 120, 102], 5)).toEqual([0, -1, 0]);
		expect(cluster([PAST, 100, 101], [100, 100, FUTURE], 5)).toEqual([-1, -1, -1]);
	});
	it("leaves items in an expanded range free, and breaks chains across one", () => {
		expect(cluster([100, 101, 103], [100, 101, 103], 5, 2, [[100, 103]])).toEqual([-1, -1, -1]);
		expect(cluster([100, 103, 106], [100, 103, 106], 5, 2, [[104, 105]])).toEqual([0, 0, -1]);
	});
	it("numbers clusters in order", () => {
		expect(cluster([1, 2, 50, 51], [1, 2, 50, 51], 5)).toEqual([0, 0, 1, 1]);
	});
});

describe("packColumns", () => {
	it("spreads markers closer than the pad", () => {
		expect(pack([100, 101, 103, 200], [100, 101, 103, 200], 5)).toEqual([0, 1, 2, 0]);
	});
	it("reuses a column once it is free", () => {
		expect(pack([0, 5, 10], [4, 9, 14], 1)).toEqual([0, 0, 0]);
		expect(pack([0, 2, 5], [4, 9, 14], 1)).toEqual([0, 1, 0]);
	});
	it("handles the sentinels without overflow", () => {
		expect(pack([PAST, 0, 10], [FUTURE, 0, 10], 5)).toEqual([0, 1, 1]);
	});
});

describe("ranges", () => {
	it("merges and searches", () => {
		const r = mergeRanges([[10, 20], [5, 8], [9, 9], [30, 40], [3, 1]]);
		expect([...r]).toEqual([5, 20, 30, 40]);
		expect(intersects(r, 21, 29)).toBe(false);
		expect(intersects(r, 0, 5)).toBe(true);
		expect(intersects(r, 40, 50)).toBe(true);
	});
});
