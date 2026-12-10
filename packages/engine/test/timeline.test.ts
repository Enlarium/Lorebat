import { describe, expect, it } from "vitest";
import type { CommandResult, Push, TimelineInfo, TimelineWindow, TimelineWindowArgs } from "@lorebat/protocol";
import { FUTURE } from "../src/kernels/timepoint/index.js";
import { readFixture, uuid, withFile } from "./helpers.js";
import { Harness } from "./harness.js";
import { eventFile } from "./store-helpers.js";

const ADA = uuid(30);
/** The fixture's events are on whole days; instants are seconds. */
const D = 86_400;
const ADA_ONLY_MAJOR = { and: [{ participant: ADA }, { not: { tag: "minor" } }] };

function opened(files = readFixture("minimal")): Harness {
	const h = new Harness();
	h.open(files);
	return h;
}

function win(h: Harness, args: Partial<TimelineWindowArgs>): TimelineWindow {
	return h.q("timeline.window", { from: -1000 * D, to: 10000 * D, globalFilter: null, strands: [{ filter: null, expanded: [] }], resolution: 1, ...args });
}

/** The fixture plus events at t = 100, 101, 103 and 200 s. */
function dense(): Harness {
	let files = readFixture("minimal");
	[100, 101, 103, 200].forEach((d, i) => (files = withFile(files, `events/${uuid(300 + i)}.json`, eventFile(uuid(300 + i), `Day ${d}`, d))));
	return opened(files);
}

describe("timeline.window", () => {
	it("draws exact, bounded and collapsed events, and counts the unknown", () => {
		const s = win(opened(), {}).strands[0]!;
		expect(s.shown).toBe(5);
		expect(s.unknown).toBe(1);
		expect(s.clusters).toEqual([]);
		expect(s.items.map((i) => i.name)).toEqual(["Birth of Bran", "Birth of Ada", "Wedding", "Harvest fair"]);
		const [bran, ada, wedding] = s.items;
		expect(bran).toMatchObject({ lo: -400 * D, hi: -30 * D, eventKind: "birth", start: { kind: "bounded", lo: -400 * D, hi: -30 * D, mid: -215 * D }, end: null });
		expect(ada).toMatchObject({ lo: 0, hi: 0, start: { kind: "exact", t: 0 }, end: null });
		expect(wedding).toMatchObject({ lo: 9000 * D, hi: 9002 * D, start: { kind: "exact", t: 9000 * D }, end: { kind: "exact", t: 9002 * D } });
		expect(s.items.every((i) => i.column === 0)).toBe(true);
		expect(s.columns).toBe(1);
	});
	it("shows indeterminate events as arrows when the window reaches them", () => {
		const s = win(opened(), { to: FUTURE }).strands[0]!;
		expect(s.items.find((i) => i.name === "Death of Ada")).toMatchObject({ lo: FUTURE, hi: FUTURE, start: { kind: "indeterminate", dir: "future" }, end: null });
	});
	it("applies each strand's filter on top of the global filter", () => {
		const two = win(opened(), { strands: [{ filter: null, expanded: [] }, { filter: ADA_ONLY_MAJOR, expanded: [] }] }).strands;
		expect(two[1]).toMatchObject({ shown: 2, unknown: 0 });
		expect(two[1]!.items.map((i) => i.name)).toEqual(["Birth of Ada"]);
		const minor = win(opened(), { globalFilter: { tag: "minor" }, strands: [{ filter: null, expanded: [] }, { filter: ADA_ONLY_MAJOR, expanded: [] }] }).strands;
		expect(minor.map((s) => [s.shown, s.items.map((i) => i.name)])).toEqual([
			[1, ["Wedding"]],
			[0, []],
		]);
	});
	it("gives sorted, unique snap targets, including the middle of a bounded point", () => {
		expect(win(opened(), {}).snaps).toEqual([-400, -215, -30, 0, 9000, 9002, 9135].map((d) => d * D));
		expect(win(opened(), { from: 8000 * D, to: 9001 * D }).snaps).toEqual([9000 * D]);
	});
	it("keeps an event that crosses into the window", () => {
		expect(win(opened(), { from: -100 * D, to: -50 * D }).strands[0]!.items.map((i) => i.name)).toEqual(["Birth of Bran"]);
	});
	it("clusters dense markers, and spreads an expanded cluster over sub-columns", () => {
		const h = dense();
		const s = win(h, { from: 50, to: 300, resolution: 5 }).strands[0]!;
		expect(s.clusters).toEqual([{ lo: 100, hi: 103, count: 3, column: 0, events: [uuid(300), uuid(301), uuid(302)] }]);
		expect(s.items.map((i) => [i.name, i.column])).toEqual([["Day 200", 0]]);
		const big = win(h, { from: 50, to: 300, resolution: 5, minClusterSize: 4 }).strands[0]!;
		expect(big.clusters).toEqual([]);
		const open = win(h, { from: 50, to: 300, resolution: 5, strands: [{ filter: null, expanded: [[100, 103]] }] }).strands[0]!;
		expect(open.clusters).toEqual([]);
		expect(open.items.map((i) => [i.name, i.column])).toEqual([
			["Day 100", 0],
			["Day 101", 1],
			["Day 103", 2],
			["Day 200", 0],
		]);
		expect(open.columns).toBe(3);
		// Zoomed in far enough, the cluster opens by itself.
		expect(win(h, { from: 50, to: 300, resolution: 1 }).strands[0]!.clusters).toEqual([]);
	});
	it("snaps to the events inside clusters too", () => {
		expect(win(dense(), { from: 50, to: 300, resolution: 5 }).snaps).toEqual([100, 101, 103, 200]);
	});
	it("rejects bad arguments", () => {
		const h = opened();
		const bad = (args: Partial<TimelineWindowArgs>) => h.send({ kind: "query", name: "timeline.window", args: { from: 0, to: 10, globalFilter: null, strands: [{ filter: null, expanded: [] }], resolution: 1, ...args } });
		expect(bad({ from: 10, to: 0 }).ok).toBe(false);
		expect(bad({ resolution: 0 }).ok).toBe(false);
		expect(bad({ resolution: 1.5 }).ok).toBe(false);
		expect(bad({ strands: [] }).ok).toBe(false);
		expect(bad({ strands: Array.from({ length: 5 }, () => ({ filter: null, expanded: [] })) }).ok).toBe(false);
		expect(bad({ strands: [{ filter: { tag: "" } as never, expanded: [] }] }).ok).toBe(false);
		expect(bad({ globalFilter: { nonsense: 1 } as never }).ok).toBe(false);
		expect(bad({ strands: [{ filter: null, expanded: [[5, 1]] }] }).ok).toBe(false);
		expect(bad({ minClusterSize: 1 }).ok).toBe(false);
	});
	it("keeps its subscription id when resubscribed, and pushes changes after a commit", () => {
		const h = opened();
		const args = { from: -1000 * D, to: 10000 * D, globalFilter: null, strands: [{ filter: null, expanded: [] }], resolution: 1 };
		const sub = h.ok<{ sub: number; result: TimelineWindow }>({ kind: "subscribe", name: "timeline.window", args });
		const re = h.ok<{ sub: number; result: TimelineWindow }>({ kind: "resubscribe", sub: sub.sub, args: { ...args, from: 8000 * D } });
		expect(re.sub).toBe(sub.sub);
		expect(re.result.strands[0]!.items.map((i) => i.name)).toEqual(["Wedding", "Harvest fair"]);

		const created = h.cmd("article.create", { subject: uuid(43) }) as CommandResult & { status: "committed" };
		h.posts.length = 0;
		h.cmd("article.setTitle", { article: created.created[0]!, title: "Great fair" });
		const push = h.posts.find((p): p is Push => typeof p === "object" && p !== null && "sub" in p && (p as Push).sub === sub.sub);
		expect((push?.result as TimelineWindow).strands[0]!.items.map((i) => i.name)).toEqual(["Wedding", "Great fair"]);
	});
});

describe("timeline.info", () => {
	it("gives the strands with labels, the calendars, the cursors and the extent", () => {
		const info = opened().q("timeline.info", {}) as TimelineInfo;
		expect(info.strands).toEqual([
			{ filter: null, label: "All events" },
			{ filter: ADA_ONLY_MAJOR, label: "Ada & ~#minor" },
		]);
		expect(info.span).toEqual({ min: -719162 * D, max: 2932897 * D - 1 });
		expect(info.calendars).toHaveLength(1);
		expect(info.calendars[0]).toMatchObject({ id: uuid(10), name: "Gregorian", week: 7, day: D });
		expect(info.calendars[0]!.meanYear / D).toBeCloseTo(365.2425, 3);
		expect(info.calendars[0]!.meanMonth / D).toBeCloseTo(30.44, 2);
		expect(info).toMatchObject({ globalFilter: null, globalLabel: null, cursors: { current: 20429 * D, inspection: null }, display: { timeline: uuid(10), astronomy: uuid(10) }, locked: true, snap: true, extent: { min: -400 * D, max: 9135 * D } });
	});
});
