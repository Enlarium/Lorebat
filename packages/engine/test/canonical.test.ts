import { describe, expect, it } from "vitest";
import { canonicalText, CanonicalError } from "../src/io/canonical.js";
import { parseJson } from "../src/io/json.js";
import { readFixture, text, uuid } from "./helpers.js";

const V = { major: 0, minor: 0, patch: 7 };

/** Rebuilds an object with its keys in reverse order, at every depth. */
function reversed(v: unknown): unknown {
	if (Array.isArray(v)) return v.map(reversed);
	if (v && typeof v === "object") {
		const out: Record<string, unknown> = {};
		for (const k of Object.keys(v).reverse()) out[k] = reversed((v as Record<string, unknown>)[k]);
		return out;
	}
	return v;
}

describe("canonicalText", () => {
	const entityFiles = readFixture("minimal").filter((f) => f.path.endsWith(".json"));

	it.each(entityFiles.map((f) => [f.path, f] as const))("reproduces %s byte for byte", (_, file) => {
		const value = parseJson(text(file)) as Record<string, unknown>;
		expect(canonicalText(value)).toBe(text(file));
	});

	it.each(entityFiles.map((f) => [f.path, f] as const))("restores key order in %s", (_, file) => {
		const value = reversed(parseJson(text(file))) as Record<string, unknown>;
		expect(canonicalText(value)).toBe(text(file));
	});

	it("sorts free-map keys numerically", () => {
		const out = canonicalText({
			uuid: uuid(1),
			type: "recurrence",
			version: V,
			template: { name: "t" },
			start: { state: "exact", day: 0 },
			period: { every: 1, unit: "day" },
			selector: [],
			duration: [],
			end: { type: "none" },
			missing: "skip",
			overrides: Object.fromEntries(
				["10", "9", "100", "0"].map((k) => [k, { status: "cancelled", expectedDay: Number(k) }]),
			),
		});
		const keys = [...out.matchAll(/^\t\t"(\d+)": \{/gm)].map((m) => m[1]);
		expect(keys).toEqual(["0", "9", "10", "100"]);
	});

	it("omits optional empty arrays and undefined fields, but keeps required empty arrays", () => {
		const out = canonicalText({
			uuid: uuid(2),
			type: "place",
			version: V,
			name: "Nowhere",
			aliases: [],
			article: undefined,
			parents: [],
		});
		expect(out).toBe(
			`{\n\t"uuid": "${uuid(2)}",\n\t"type": "place",\n\t"version": {\n\t\t"major": 0,\n\t\t"minor": 0,\n\t\t"patch": 7\n\t},\n\t"name": "Nowhere",\n\t"parents": []\n}\n`,
		);
	});

	it("orders each time-point state by its own branch", () => {
		const out = canonicalText({
			uuid: uuid(3),
			type: "event",
			version: V,
			name: "e",
			kind: "general",
			start: { end: { day: 5, state: "exact" }, start: { dir: "past", state: "indeterminate" }, state: "bounded" },
			end: { day: 5, state: "exact" },
			description: "",
			tags: [],
			participants: [],
			places: [],
		});
		expect(out).toContain('"start": {\n\t\t"state": "bounded",\n\t\t"start": {\n\t\t\t"state": "indeterminate",\n\t\t\t"dir": "past"\n\t\t},\n\t\t"end": {\n\t\t\t"state": "exact",\n\t\t\t"day": 5');
	});

	it("rejects non-integers and unknown fields", () => {
		const place = { uuid: uuid(4), type: "place", version: V, name: "p", parents: [] };
		expect(() => canonicalText({ ...place, version: { ...V, patch: 1.5 } })).toThrowError(CanonicalError);
		expect(() => canonicalText({ ...place, colour: "red" })).toThrowError(/unknown field "colour"/);
	});
});
