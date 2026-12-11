import { describe, expect, it } from "vitest";
import type { TimePoint, Uuid } from "@lorebat/protocol";
import { editJson, readFixture, uuid } from "./helpers.js";
import { Harness } from "./harness.js";

const WEDDING = uuid(42);
const FAIR = uuid(43);
const BINDING = `bindings/${uuid(70)}.json`;
/** The minimal fixture's span ends here. */
const SPAN_MAX = 253402300799;

const exact = (t: number): TimePoint => ({ state: "exact", t });

function opened(mode: "warn" | "move" = "warn"): Harness {
	const h = new Harness();
	h.open(editJson(readFixture("minimal"), BINDING, (b) => (b["mode"] = mode)));
	return h;
}

function point(h: Harness, id: Uuid, field: "start" | "end"): unknown {
	return h.q("entity.get", { ids: [id] })[0]![field];
}

describe("events and the timeline span", () => {
	it("refuses exact instants outside it, on create and on edit", () => {
		const h = opened();
		const outside: TimePoint[] = [exact(SPAN_MAX + 1), { state: "bounded", start: { state: "exact", t: 0 }, end: { state: "exact", t: SPAN_MAX + 1 } }];
		for (const p of outside) {
			expect(h.cmd("event.create", { name: "Later", start: exact(0), end: p })).toMatchObject({ status: "rejected", reason: "outsideSpan" });
			expect(h.cmd("event.setStart", { event: WEDDING, point: p })).toMatchObject({ status: "rejected", reason: "outsideSpan" });
		}
		expect(h.cmd("event.setEnd", { event: WEDDING, point: exact(SPAN_MAX) }).status).toBe("committed");
		expect(h.cmd("event.setEnd", { event: WEDDING, point: { state: "indeterminate", dir: "future" } }).status).toBe("committed");
	});
});

describe("events and move bindings", () => {
	it("refuses to change the anchor point, which would leave the dependent behind", () => {
		const h = opened("move");
		const before = point(h, WEDDING, "start");
		expect(h.cmd("event.setStart", { event: WEDDING, point: exact(5) })).toMatchObject({ status: "rejected", reason: "unsupported", subjects: [WEDDING, uuid(70)] });
		expect(point(h, WEDDING, "start")).toEqual(before);
	});

	it("allows the other point, the dependent and a warn binding's anchor", () => {
		const h = opened("move");
		expect(h.cmd("event.setEnd", { event: WEDDING, point: exact(9_999) }).status).toBe("committed");
		expect(h.cmd("event.setStart", { event: FAIR, point: exact(5) }).status).toBe("committed");
		expect(opened("warn").cmd("event.setStart", { event: WEDDING, point: exact(5) }).status).toBe("committed");
	});
});
