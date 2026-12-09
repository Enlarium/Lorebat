import { describe, expect, it } from "vitest";
import type { FilterExpr } from "@lorebat/protocol";
import { describeFilter, evaluateFilter } from "../src/model/filter.js";
import { timelineIndex } from "../src/model/indexes.js";
import type { Store } from "../src/model/store.js";
import { editJson, readFixture, uuid, withFile } from "./helpers.js";
import { storeOf } from "./store-helpers.js";

const ADA = uuid(30);
const BRAN = uuid(31);
const VALE = uuid(80);
const VALEHOLD = uuid(81);
const MARRIAGE = uuid(50);
const SAVED = uuid(90);

/** The matching events' numbers (uuid(n)). */
function match(store: Store, expr: FilterExpr | null): number[] {
	const set = evaluateFilter(store, expr);
	const index = timelineIndex(store);
	return index.events.filter((_, h) => set[h]).map((e) => Number(e.uuid.slice(-12)));
}

const filterFile = (id: string, name: string, expr: FilterExpr) => JSON.stringify({ uuid: id, type: "filter", version: { major: 0, minor: 0, patch: 7 }, name, expr });

describe("evaluateFilter", () => {
	const store = storeOf();
	it("matches everything with no filter", () => {
		expect(match(store, null)).toEqual([40, 41, 42, 43, 44, 45]);
	});
	it("matches participants, and the subjects of births and deaths", () => {
		expect(match(store, { participant: ADA })).toEqual([40, 41, 42]);
		expect(match(store, { participant: BRAN })).toEqual([42, 44, 45]);
	});
	it("lends a relationship's participants to the events that bound it", () => {
		const files = editJson(readFixture("minimal"), `relationships/${MARRIAGE}.json`, (r) => (r["end"] = { event: uuid(43), point: "start" }));
		expect(match(storeOf(files), { participant: ADA })).toEqual([40, 41, 42, 43]);
	});
	it("matches every place inside a place", () => {
		expect(match(store, { place: VALE })).toEqual([42]);
		expect(match(store, { place: VALEHOLD })).toEqual([42]);
		expect(match(store, { place: uuid(999) })).toEqual([]);
	});
	it("matches tags and categories exactly", () => {
		expect(match(store, { tag: "minor" })).toEqual([42]);
		expect(match(store, { tag: "Minor" })).toEqual([]);
		expect(match(store, { category: "wedding" })).toEqual([42]);
	});
	it("combines with and, or and not", () => {
		expect(match(store, { and: [{ participant: ADA }, { not: { tag: "minor" } }] })).toEqual([40, 41]);
		expect(match(store, { or: [{ tag: "fair" }, { participant: BRAN }] })).toEqual([42, 43, 44, 45]);
	});
	it("evaluates saved filters", () => {
		expect(match(store, { filter: SAVED })).toEqual([40, 41]);
		expect(match(store, { not: { filter: SAVED } })).toEqual([42, 43, 44, 45]);
	});
	it("matches nothing for a missing filter, or one in a loop", () => {
		expect(match(store, { filter: uuid(999) })).toEqual([]);
		let files = withFile(readFixture("minimal"), `filters/${uuid(91)}.json`, filterFile(uuid(91), "A", { or: [{ tag: "fair" }, { filter: uuid(92) }] }));
		files = withFile(files, `filters/${uuid(92)}.json`, filterFile(uuid(92), "B", { filter: uuid(91) }));
		files = withFile(files, `filters/${uuid(93)}.json`, filterFile(uuid(93), "Self", { and: [{ tag: "fair" }, { filter: uuid(93) }] }));
		files = withFile(files, `filters/${uuid(94)}.json`, filterFile(uuid(94), "Uses A", { or: [{ tag: "minor" }, { filter: uuid(91) }] }));
		const s = storeOf(files);
		expect(match(s, { filter: uuid(91) })).toEqual([]);
		expect(match(s, { filter: uuid(92) })).toEqual([]);
		expect(match(s, { filter: uuid(93) })).toEqual([]);
		expect(match(s, { filter: uuid(94) })).toEqual([42]);
		expect(match(s, { not: { filter: uuid(91) } })).toEqual([40, 41, 42, 43, 44, 45]);
	});
});

describe("describeFilter", () => {
	const store = storeOf();
	it("writes filters with names", () => {
		expect(describeFilter(store, null)).toBe("All events");
		expect(describeFilter(store, { and: [{ participant: ADA }, { not: { tag: "minor" } }] })).toBe("Ada & ~#minor");
		expect(describeFilter(store, { or: [{ and: [{ place: VALE }, { category: "wedding" }] }, { filter: SAVED }] })).toBe('(The Vale & "wedding") | ‹Ada, major events›');
	});
});
