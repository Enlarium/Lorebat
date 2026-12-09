import { describe, expect, it } from "vitest";
import type { EntityData, Push, TimelineWindow, Uuid } from "@lorebat/protocol";
import { uuid } from "./helpers.js";
import { Harness } from "./harness.js";

const BIRTH_OF_ADA = uuid(40);
const WEDDING = uuid(42);
const MARRIAGE = uuid(50);
const BINDING = uuid(70);
const FAIR = uuid(43);

function opened(): Harness {
	const h = new Harness();
	h.open();
	return h;
}

function get(h: Harness, id: Uuid): EntityData | null {
	return h.q("entity.get", { ids: [id] })[0] ?? null;
}

const WINDOW = { from: -1000, to: 20000, globalFilter: null, strands: [{ filter: null, expanded: [] }], resolution: 1 };

describe("event commands", () => {
	it("creates a general event with any time points, shown in a live window", () => {
		const h = opened();
		const sub = h.ok<{ sub: number }>({ kind: "subscribe", name: "timeline.window", args: WINDOW });
		const r = h.cmd("event.create", {
			name: "  Coronation ",
			start: { state: "bounded", start: { state: "exact", day: 500 }, end: { state: "exact", day: 520 } },
			end: { state: "exact", day: 600 },
			category: "politics",
			tags: ["royal", "royal", " "],
		});
		expect(r.status).toBe("committed");
		if (r.status !== "committed") return;
		const id = r.created[0]!;
		expect(get(h, id)).toMatchObject({ type: "event", kind: "general", name: "Coronation", category: "politics", tags: ["royal"], description: "", participants: [], places: [] });
		const push = h.posts.filter((p): p is Push => (p as Push).sub === sub.sub).at(-1)!;
		expect((push.result as TimelineWindow).strands[0]!.items.map((i) => i.event)).toContain(id);
	});

	it("sets start and end in every state, the name and the details", () => {
		const h = opened();
		for (const point of [
			{ state: "unknown" as const },
			{ state: "indeterminate" as const, dir: "past" as const },
			{ state: "bounded" as const, start: { state: "indeterminate" as const, dir: "past" as const }, end: { state: "exact" as const, day: 9001 } },
			{ state: "exact" as const, day: 8999 },
		]) {
			expect(h.cmd("event.setStart", { event: WEDDING, point }).status).toBe("committed");
			expect(get(h, WEDDING)!["start"]).toEqual(point);
		}
		h.cmd("event.setEnd", { event: WEDDING, point: { state: "indeterminate", dir: "future" } });
		expect(get(h, WEDDING)!["end"]).toEqual({ state: "indeterminate", dir: "future" });
		h.cmd("event.setName", { event: WEDDING, name: "Royal wedding" });
		h.cmd("event.setDetails", { event: WEDDING, category: "feast", description: "A feast." });
		expect(get(h, WEDDING)).toMatchObject({ name: "Royal wedding", category: "feast", description: "A feast." });
		h.cmd("event.setDetails", { event: WEDDING, category: "" });
		expect(get(h, WEDDING)!["category"]).toBeUndefined();
	});

	it("refuses a malformed time point or a blank name", () => {
		const h = opened();
		const bad = h.send({ kind: "command", name: "event.setStart", args: { event: WEDDING, point: { state: "exact" } as never } });
		expect(bad).toMatchObject({ ok: false, error: { code: "invalidArgs" } });
		const blank = h.send({ kind: "command", name: "event.setName", args: { event: WEDDING, name: " " } });
		expect(blank).toMatchObject({ ok: false, error: { code: "invalidArgs" } });
	});

	it("sets a deleted birth to unknown", () => {
		const h = opened();
		h.cmd("event.delete", { event: BIRTH_OF_ADA });
		expect(get(h, BIRTH_OF_ADA)).toMatchObject({ start: { state: "unknown" }, end: { state: "unknown" } });
	});

	it("asks before clearing the bounds an event gives, then deletes it", () => {
		const h = opened();
		const asked = h.cmd("event.delete", { event: WEDDING });
		expect(asked).toMatchObject({ status: "needsConfirmation", prompt: { kind: "clearBounds", subjects: [MARRIAGE, BINDING] } });
		if (asked.status !== "needsConfirmation") return;
		expect(h.cmd("event.delete", { event: WEDDING, token: asked.token }).status).toBe("committed");
		expect(get(h, WEDDING)).toBeNull();
		expect(get(h, MARRIAGE)!["start"]).toBeNull();
		expect(get(h, BINDING)).toBeNull();
		h.cmd("history.undo", {});
		expect(get(h, WEDDING)).not.toBeNull();
		expect(get(h, BINDING)).not.toBeNull();
	});

	it("refuses to delete a recurrence's instance for now", () => {
		const h = opened();
		expect(h.cmd("event.delete", { event: FAIR })).toMatchObject({ status: "rejected", reason: "unsupported" });
	});
});
