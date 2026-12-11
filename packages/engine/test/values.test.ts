// Live values in article bodies: docs/wiki/live-values.md.
import { describe, expect, it } from "vitest";
import { ageOn, compile, SOLAR, type CalendarSpec } from "../src/kernels/calendar/index.js";
import { Harness } from "./harness.js";
import { editJson, readFixture, text, uuid } from "./helpers.js";

const GREGORIAN = uuid(10), EARTH = uuid(11), MOON = uuid(12), SUN = uuid(14);
const ADA = uuid(30), BRAN = uuid(31), WEDDING = uuid(42);
const VIEW = "view.json";
const ARTICLE = uuid(21);

function opened(files = readFixture("minimal")): Harness {
	const h = new Harness();
	h.open(files);
	return h;
}

const value = (h: Harness, ref: string) => h.q("values.resolve", { refs: [ref] })[ref]!;
const textOf = (h: Harness, ref: string) => value(h, ref).text;

describe("live values", () => {
	it("reads a body's values, named by their path", () => {
		const h = opened();
		expect(value(h, `${EARTH}#day`)).toEqual({ path: "astronomy.Earth.day", text: "24 h", page: EARTH });
		expect(textOf(h, `${EARTH}#yearInDays`)).toBe("365.242");
		expect(textOf(h, `${EARTH}#month`)).toBeNull();
		expect(textOf(h, `${MOON}#month`)).toMatch(/standard days$/);
		expect(textOf(h, `${SUN}#year`)).toBeNull();
		expect(textOf(h, `${EARTH}#colour`)).toBeNull();
		expect(value(h, `${uuid(999)}#day`)).toEqual({ path: null, text: null, page: null });
	});

	it("reads a calendar's names and facts, and the cursor's date", () => {
		const h = opened();
		expect(textOf(h, `${GREGORIAN}#weekday.1`)).toBe("Monday");
		expect(textOf(h, `${GREGORIAN}#weekday.8`)).toBeNull();
		expect(textOf(h, `${GREGORIAN}#month.2`)).toBe("February");
		expect(textOf(h, `${GREGORIAN}#daysPerWeek`)).toBe("7");
		expect(textOf(h, `${GREGORIAN}#monthsPerYear`)).toBe("12");
		expect(textOf(h, `${GREGORIAN}#daysPerYear`)).toBe("365.24");
		expect(textOf(h, `${GREGORIAN}#today`)).toBe("2025 AD December 7");
		expect(textOf(h, `${GREGORIAN}#todayWeekday`)).toBe("Sunday");
		expect(textOf(h, `${GREGORIAN}#todayMonth`)).toBe("December");
		expect(textOf(h, `${GREGORIAN}#todayYear`)).toBe("2025 AD");
	});

	it("gives ages and dates at the cursor, in the wiki's calendar or the counter", () => {
		const h = opened();
		expect(textOf(h, `${ADA}#age`)).toBe("55");
		expect(textOf(h, `${BRAN}#age`)).toBe("56–57");
		expect(textOf(h, `${WEDDING}#start`)).toBe("1994 AD August 23");
		h.cmd("view.setCursors", { current: -100_000_000, inspection: null });
		expect(textOf(h, `${ADA}#age`)).toBe("not yet born");
		h.cmd("view.setCursors", { current: 0, inspection: 31_557_600 * 10 });
		expect(textOf(h, `${ADA}#age`)).toBe("10");
		h.cmd("view.setDisplay", { view: "wiki", calendar: null });
		expect(textOf(h, `${ADA}#age`)).toBe("10 yr");
		expect(textOf(h, `${WEDDING}#start`)).toMatch(/ d /);
	});

	it("follows renames and edits on the page, and indexes them", () => {
		const h = opened();
		h.cmd("article.setBody", { article: ARTICLE, body: `A day lasts [[${EARTH}#day]].\n` });
		expect(h.page(ARTICLE).values[`${EARTH}#day`]!.text).toBe("24 h");
		const draft = { ...(h.q("entity.get", { ids: [EARTH] })[0] as unknown as Record<string, unknown>) };
		for (const k of ["uuid", "type", "version"]) delete draft[k];
		const r = h.cmd("body.edit", { body: EARTH, draft: { ...draft, name: "Terra", spin: { solarDay: { m: 30, e: 0, unit: "h" }, pinned: ["solarDay"] } } as never, mode: "keepMoments" });
		expect(r.status).toBe("committed");
		expect(h.page(ARTICLE).values[`${EARTH}#day`]).toMatchObject({ path: "astronomy.Terra.day", text: "30 h" });
		expect(h.q("search", { text: "lasts 30 h" }).map((x) => x.page.article)).toContain(ARTICLE);
		expect(h.q("article.backlinks", { id: EARTH }).map((p) => p.article)).toContain(ARTICLE);
	});

	it("lists what can be referenced", () => {
		const catalog = opened().q("values.catalog", {});
		const earth = catalog.find((e) => e.uuid === EARTH)!;
		expect(earth).toMatchObject({ namespace: "astronomy", name: "Earth", detail: "orbits Sun" });
		expect(earth.fields.map((f) => f.field)).not.toContain("month");
		expect(catalog.find((e) => e.uuid === GREGORIAN)!.fields.map((f) => f.field)).toContain("weekday.7");
		expect(catalog.find((e) => e.uuid === ADA)!.fields).toEqual([{ field: "age", text: "55" }]);
	});
});

describe("view.setCursors", () => {
	it("clamps to the span and saves in view.json", () => {
		const h = opened();
		h.cmd("view.setCursors", { current: 9e15, inspection: -9e15 });
		expect(h.q("timeline.info", {}).cursors).toEqual({ current: 253402300799, inspection: -62135596800 });
		expect(h.batch().writes.map((w) => w.path)).toContain(VIEW);
	});
});

describe("format 0.0.10", () => {
	it("opens a 0.0.9 project and stamps what it changes", () => {
		const h = opened(editJson(readFixture("minimal"), VIEW, (v) => (v["version"] = { major: 0, minor: 0, patch: 9 })));
		h.cmd("view.setDisplay", { view: "wiki", calendar: GREGORIAN });
		const view = JSON.parse(text(h.batch().writes.find((w) => w.path === VIEW) as never)) as { version: { patch: number }; display: object };
		expect(view.version.patch).toBe(10);
		expect(view.display).toMatchObject({ wiki: GREGORIAN });
	});
});

describe("ages", () => {
	// 365-day years of two months, the second a day longer every fourth year.
	const spec: CalendarSpec = {
		kind: SOLAR, mean: false, epochDay: 0, epochYear: 0, epochWeekday: 0, weekdays: 7,
		minYear: 0, maxYear: 20, spanMin: 0, spanMax: 8000,
		monthBase: Int32Array.of(337, 28), monthFlags: Uint8Array.of(0, 0), rules: Int32Array.of(4, 0, 1, 1), leapMonth: -1,
		solarNano: 0n, lunarNano: 0n, phaseNano: 0n, deltaNano: 0n, yearStartRule: 0,
	};

	it("counts a leap day's birthday on the last real day before it", () => {
		const c = compile(spec).compiled!;
		const born = 337 + 28; // Year 0, month 2, day 29.
		const yearOne = 366 + 337 + 27; // Year 1, month 2, day 28.
		expect(ageOn(c, born, born - 1)).toBe(0);
		expect(ageOn(c, born, yearOne - 1)).toBe(0);
		expect(ageOn(c, born, yearOne)).toBe(1);
	});
});
