import { describe, expect, it } from "vitest";
import { fade, MAX_RELATION, relations, type RelatedBody } from "../src/astronomy/relation.js";

// sun ─┬─ a ─┬─ a1 ── a1x ── a1xy ── a1xyz ── a1xyzw
//      │     └─ a2
//      └─ b ─── b1 ── b1x
const tree: [string, string | null][] = [
	["sun", null],
	["a", "sun"],
	["a1", "a"],
	["a1x", "a1"],
	["a1xy", "a1x"],
	["a1xyz", "a1xy"],
	["a1xyzw", "a1xyz"],
	["a2", "a"],
	["b", "sun"],
	["b1", "b"],
	["b1x", "b1"],
];
const bodies: RelatedBody[] = tree.map(([uuid, parent]) => ({ uuid, given: { parent } }));
const of = (focus: string) => Object.fromEntries(relations(focus, bodies));

describe("orbit relation", () => {
	it("ranks orbits by their distance from the focus and its parent", () => {
		const r = of("a1");
		expect(r["a1"]).toBe(1); // own
		expect(r["a1x"]).toBe(2); // satellite
		expect(r["a2"]).toBe(2); // sibling
		expect(r["a"]).toBe(3); // the parent's own orbit
		expect(r["a1xy"]).toBe(3); // grandchild
		expect(r["b"]).toBe(3); // the parent's sibling
		expect(r["b1"]).toBe(4); // cousin
		expect(r["b1x"]).toBe(5);
		expect(r["sun"]).toBeUndefined(); // no orbit
	});

	it("moves everything up one around a central body", () => {
		const r = of("sun");
		expect(r["a"]).toBe(1);
		expect(r["b"]).toBe(1);
		expect(r["a1"]).toBe(2);
		expect(r["a1x"]).toBe(3);
	});

	it("leaves out orbits past the cutoff", () => {
		const r = of("b1x");
		expect(r["a1xyzw"]).toBeUndefined();
		expect(Math.max(...Object.values(r))).toBeLessThanOrEqual(MAX_RELATION);
	});

	it("fades each step out", () => {
		expect(fade(1)).toBe(1);
		for (let r = 2; r <= MAX_RELATION; r++) expect(fade(r)).toBeLessThan(fade(r - 1));
	});
});
