// The calendar and time-difference schemas: docs/format/calendars.md.
import { describe, expect, it } from "vitest";
import { canonicalText } from "../src/io/canonical.js";
import { validateEntity } from "../src/io/schema.js";
import { readFixture, text, uuid } from "./helpers.js";

const header = (type: string) => ({ uuid: uuid(1), type, version: { major: 0, minor: 0, patch: 7 } });
const months = (names: string[], extra: (i: number) => object = () => ({})) =>
	names.map((name, i) => ({ id: uuid(200 + i), name, ...extra(i) }));
const EARTH = uuid(11);
const MOON = uuid(12);

const base = {
	epochDay: 0,
	epochYear: 1,
	epochWeekday: 3,
	yearNumbering: { kind: "astronomical" },
	range: { minYear: 1, maxYear: 1000 },
	weekdays: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
	leapRules: [],
};
const crescent = { ...header("calendar"), name: "Crescent", kind: "lunar", intercalation: "mean", satellite: MOON, align: "manual", phaseNano: 0, ...base, months: months(["Wolf", "Snow", "Worm"]) };
const tide = {
	...header("calendar"),
	name: "Tide",
	kind: "lunisolar",
	intercalation: "mean",
	body: EARTH,
	satellite: MOON,
	align: "manual",
	phaseNano: 0,
	...base,
	months: months(["Fern", "Fern II", "Gale"], (i) => (i === 1 ? { leap: true } : {})),
	yearStart: "onOrAfter",
};
const even = {
	...header("calendar"),
	name: "Even",
	kind: "solar",
	intercalation: "mean",
	body: EARTH,
	align: "manual",
	phaseNano: 0,
	...base,
	months: [...months(["One", "Two"], () => ({ length: 30 })), { id: uuid(299), name: "Epagomenal", length: 5, intercalary: true }],
	leapMonth: uuid(299),
};
const reckoning = {
	...header("calendar"),
	name: "Reckoning",
	kind: "solar",
	intercalation: "rules",
	body: EARTH,
	...base,
	months: [
		{ id: uuid(300), name: "Yule", length: 2, intercalary: true, attach: "next" },
		{ id: uuid(301), name: "Frostmonth", length: 30 },
	],
	leapRules: [{ every: 4, offset: 0, month: uuid(301), days: 1 }],
};
const eras = { ...reckoning, yearNumbering: { kind: "eras", boundaries: [{ name: "Shōwa", event: uuid(40), firstYear: 1 }], before: "Before" } };

/** Drops `undefined` fields, as a file would. */
const plain = (v: object): unknown => JSON.parse(JSON.stringify(v));

describe("calendar schema", () => {
	it("accepts each kind and intercalation", () => {
		for (const c of [crescent, { ...crescent, body: EARTH }, tide, even, reckoning, eras]) {
			expect(validateEntity(c), c.name).toEqual({ ok: true });
			expect(() => canonicalText(c)).not.toThrow();
		}
	});

	it("rejects fields that don't match the kind and intercalation", () => {
		const bad: [string, object][] = [
			["rules with align", { ...reckoning, align: "cycles" }],
			["rules month without length", { ...reckoning, months: months(["X"]) }],
			["mean with leap rules", { ...even, leapRules: reckoning.leapRules }],
			["phaseNano without align manual", { ...even, align: "cycles" }],
			["solar mean without leapMonth", { ...even, leapMonth: undefined }],
			["lunar mean with month lengths", { ...crescent, months: months(["A"], () => ({ length: 30 })) }],
			["solar with a satellite", { ...even, satellite: MOON }],
			["solar without a body", { ...reckoning, body: undefined }],
			["lunar without a satellite", { ...crescent, satellite: undefined }],
			["lunisolar without a body", { ...tide, body: undefined }],
			["lunisolar without a satellite", { ...tide, satellite: undefined }],
			["lunisolar mean without a leap month", { ...tide, months: months(["A", "B"]) }],
			["lunisolar mean with two leap months", { ...tide, months: months(["A", "B", "C"], (i) => (i > 0 ? { leap: true } : {})) }],
			["attach on a regular month", { ...reckoning, months: [{ id: uuid(301), name: "F", length: 30, attach: "next" }] }],
			["a month both intercalary and leap", { ...reckoning, months: [{ id: uuid(301), name: "F", length: 30, intercalary: true, leap: true }] }],
			["era numbering without an after name", { ...reckoning, yearNumbering: { kind: "era", before: "BC" } }],
		];
		for (const [why, c] of bad) expect(validateEntity(plain(c)).ok, why).toBe(false);
	});
});

const fixture = readFixture("minimal");
const recurrence = text(fixture.find((f) => f.path.startsWith("recurrences/"))!);
const withSelector = (selector: object[]): unknown => JSON.parse(recurrence, (k, v: unknown) => (k === "selector" ? selector : v));

describe("time-difference schema", () => {
	it("accepts the nth, at and onMiss forms", () => {
		const ok = [
			[{ op: "nth", n: -1, unit: "week", within: "month", fit: "full" }],
			[{ op: "nth", n: 5, unit: "weekday", weekday: 4 }],
			[{ op: "nth", n: 3, unit: "day", within: "year", onMiss: "clamp" }],
			[{ op: "nth", n: 13, unit: "month", within: "year" }],
			[{ op: "at", month: uuid(105), day: 31 }],
		];
		for (const s of ok) expect(validateEntity(withSelector(s)), JSON.stringify(s)).toEqual({ ok: true });
	});

	it("rejects incomplete or removed forms", () => {
		const bad = [
			[{ op: "nth", n: 1, unit: "week" }],
			[{ op: "nth", n: 1, unit: "weekday" }],
			[{ op: "nth", n: 1, unit: "day", fit: "full" }],
			[{ op: "nth", n: 1, unit: "month" }],
			[{ op: "nth", n: 1, unit: "month", within: "month" }],
			[{ op: "lastValid", day: 3 }],
		];
		for (const s of bad) expect(validateEntity(withSelector(s)).ok, JSON.stringify(s)).toBe(false);
	});
});

describe("recurrence schema", () => {
	const rule = JSON.parse(recurrence) as Record<string, unknown>;
	const event = JSON.parse(text(fixture.find((f) => f.path === `events/${uuid(43)}.json`)!)) as Record<string, unknown>;

	it("keeps detached overrides in their own list, and links their events without an index", () => {
		const detached = [{ status: "cancelled", expectedDay: 9000 }, { status: "materialized", expectedDay: 9135, event: uuid(43) }];
		expect(validateEntity({ ...rule, detached })).toEqual({ ok: true });
		expect(() => canonicalText({ ...rule, detached })).not.toThrow();
		expect(validateEntity({ ...event, recurrence: { rule: uuid(60) } })).toEqual({ ok: true });
	});

	it("rejects an empty or indexed detached list", () => {
		expect(validateEntity({ ...rule, detached: [] }).ok).toBe(false);
		expect(validateEntity({ ...rule, detached: { "0": { status: "cancelled", expectedDay: 1 } } }).ok).toBe(false);
	});
});

describe("article schema", () => {
	const generic = { ...header("article"), title: "Dragons" };
	const linked = { ...header("article"), subject: uuid(30) };

	it("gives a generic article a title and optional aliases", () => {
		expect(validateEntity(generic)).toEqual({ ok: true });
		expect(validateEntity({ ...generic, aliases: ["Wyrms", "Drakes"] })).toEqual({ ok: true });
		expect(() => canonicalText({ ...generic, aliases: ["Wyrms"] })).not.toThrow();
	});

	it("gives an article with a subject neither title nor aliases", () => {
		expect(validateEntity(linked)).toEqual({ ok: true });
		expect(validateEntity({ ...linked, title: "Ada (queen)" }).ok).toBe(false);
		expect(validateEntity({ ...linked, aliases: ["Ada"] }).ok).toBe(false);
	});

	it("rejects an article with neither, or with empty or repeated aliases", () => {
		expect(validateEntity(header("article")).ok).toBe(false);
		expect(validateEntity({ ...generic, aliases: [""] }).ok).toBe(false);
		expect(validateEntity({ ...generic, aliases: ["Wyrms", "Wyrms"] }).ok).toBe(false);
	});
});

describe("minimal fixture", () => {
	it("is in canonical form", () => {
		for (const f of fixture.filter((f) => f.path.endsWith(".json"))) {
			expect(canonicalText(JSON.parse(text(f)) as Record<string, unknown>), f.path).toBe(text(f));
		}
	});
});
