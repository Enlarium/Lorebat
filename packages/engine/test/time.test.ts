// Instants, calendar clocks and the counter: docs/format/calendars/timeline.md and
// #the-counter. Every stored moment is SI seconds from t = 0; each calendar counts its own world's
// days from its epoch.
import { describe, expect, it } from "vitest";
import type { CalendarDraft, CompiledCalendarData, Uuid } from "@lorebat/protocol";
import {
	counterGranularity,
	counterTicks,
	dayOf,
	formatCounter,
	formatInstant,
	formatSiCounter,
	FUTURE,
	FUTURE_DAY,
	inputInstant,
	instantIn,
	PAST,
	PAST_DAY,
	parseCounter,
	startOf,
	timeOfDay,
	type CalendarView,
	type Clock,
} from "../src/kernels/calendar/index.js";
import { editJson, readFixture, uuid, withFile } from "./helpers.js";
import { Harness } from "./harness.js";
import { CURRENT_VERSION } from "../src/io/version.js";

const D = 86_400;
const GREGORIAN = uuid(10);
const SUN = uuid(14);
const THIRTY = uuid(600);
const THIRTIAN = uuid(601);

describe("clocks", () => {
	const earth: Clock = { epoch: 0, dayNs: D * 1e9 };
	const thirty: Clock = { epoch: 7 * 3600, dayNs: 30 * 3600 * 1e9 };
	// A day that is no whole number of seconds: 24 h 39 min 35.244 s.
	const odd: Clock = { epoch: -12345, dayNs: 88_775_244_000_000 };

	it("puts instants in local days, negatives included", () => {
		expect(dayOf(earth, 0)).toBe(0);
		expect(dayOf(earth, -1)).toBe(-1);
		expect(dayOf(earth, D - 1)).toBe(0);
		expect(dayOf(earth, D)).toBe(1);
		expect(dayOf(thirty, 7 * 3600 - 1)).toBe(-1);
		expect(dayOf(thirty, 7 * 3600 + 30 * 3600)).toBe(1);
	});

	it("round-trips day starts, whole-second days or not", () => {
		for (const c of [earth, thirty, odd]) {
			for (const d of [-1_000_000, -365, -2, -1, 0, 1, 2, 365, 1_000_000]) {
				const t = startOf(c, d);
				expect(Number.isInteger(t)).toBe(true);
				expect(dayOf(c, t)).toBe(d);
				expect(dayOf(c, t - 1)).toBe(d - 1);
			}
		}
	});

	it("gives the share of the day passed, and instants within a day", () => {
		expect(timeOfDay(earth, D / 4)).toBeCloseTo(0.25, 12);
		expect(timeOfDay(thirty, 7 * 3600 + 15 * 3600)).toBeCloseTo(0.5, 12);
		expect(instantIn(thirty, 0, 0.5)).toBe(7 * 3600 + 15 * 3600);
		expect(instantIn(odd, -3, 0)).toBe(startOf(odd, -3));
	});

	it("keeps the sentinels", () => {
		expect(dayOf(earth, PAST)).toBe(PAST_DAY);
		expect(dayOf(earth, FUTURE)).toBe(FUTURE_DAY);
		expect(startOf(earth, PAST_DAY)).toBe(PAST);
		expect(startOf(earth, FUTURE_DAY)).toBe(FUTURE);
	});
});

describe("the counter", () => {
	it("shows a duration from t = 0 in SI units", () => {
		expect(formatCounter(0)).toBe("t = 0 d 00:00:00");
		expect(formatCounter(D + 3600 + 61)).toBe("t = 1 d 01:01:01");
		expect(formatCounter(-D)).toBe("t = −1 d 00:00:00");
		expect(formatCounter(20429 * D, false)).toBe("t = 20,429 d");
		expect(formatCounter(100_000 * D)).toBe("t = 273.79 yr");
		expect(formatCounter(-2.5e6 * 31_557_600)).toBe("t = −2.5 Myr");
		expect(formatCounter(1.5e8 * 31_557_600)).toBe("t = 150 Myr");
		// Past the representable instants, about ±285 million years, only the sentinels remain.
		expect(formatCounter(4.6e9 * 31_557_600)).toBe("Future");
		expect(formatCounter(PAST)).toBe("Past");
		expect(formatCounter(FUTURE)).toBe("Future");
	});

	it("reads what it writes, and plain values with units", () => {
		for (const t of [0, 1, D + 3600 + 61, -(D + 3600), 20429 * D]) expect(parseCounter(formatCounter(t))).toBe(t);
		expect(parseCounter("t = −1 d 01:00")).toBe(-(D + 3600));
		expect(parseCounter("12 h")).toBe(12 * 3600);
		expect(parseCounter("2 Myr")).toBe(2e6 * 31_557_600);
		expect(parseCounter("3600")).toBe(3600);
		expect(parseCounter("3 parsecs")).toBeNull();
		expect(parseCounter("2 h 01:00")).toBeNull();
		expect(parseCounter("1 d 25:00")).toBeNull();
	});

	it("writes SI seconds with metric prefixes, and reads them back", () => {
		expect(formatSiCounter(0)).toBe("t = 0 s");
		expect(formatSiCounter(512)).toBe("t = 512 s");
		expect(formatSiCounter(12_345_600)).toBe("t = 12.3456 Ms");
		expect(formatSiCounter(-4.2e9)).toBe("t = −4.2 Gs");
		expect(formatSiCounter(FUTURE)).toBe("Future");
		expect(parseCounter("3.2 Ms")).toBe(3_200_000);
		expect(parseCounter("t = −4.2 Gs")).toBe(-4.2e9);
		expect(parseCounter(formatSiCounter(12_345_600))).toBe(12_345_600);
		expect(parseCounter("1 ms")).toBeNull();
	});

	it("ticks at round SI steps", () => {
		expect(counterGranularity(3000)).toEqual({ unit: "h", step: 1 });
		expect(counterGranularity(40 * D)).toEqual({ unit: "d", step: 50 });
		expect(counterGranularity(3 * 31_557_600)).toEqual({ unit: "yr", step: 5 });
		const days = counterTicks(-D, 2 * D, { unit: "d", step: 1 })!;
		expect(days.map((k) => [k.t, k.label])).toEqual([
			[-D, "−1 d"],
			[0, "0 d"],
			[D, "1 d"],
			[2 * D, "2 d"],
		]);
		const hours = counterTicks(D - 3600, D + 3600, { unit: "h", step: 1 })!;
		expect(hours.map((k) => [k.label, k.major])).toEqual([
			["23:00", false],
			["1 d", true],
			["01:00", false],
		]);
		expect(counterTicks(0, 1e9, { unit: "s", step: 1 })).toBeNull();
	});
});

/** The fixture with a world of 30-hour days around its Sun, and a calendar kept on it. */
function twoWorlds(): Harness {
	let files = readFixture("minimal");
	const v = { ...CURRENT_VERSION };
	files = withFile(
		files,
		`bodies/${THIRTY}.json`,
		JSON.stringify({
			uuid: THIRTY,
			type: "body",
			version: v,
			name: "Thirty",
			class: "terrestrial",
			parent: SUN,
			bulk: { mass: { m: 1, e: 0, unit: "earthMass" }, radius: { m: 1, e: 0, unit: "earthRadius" }, pinned: ["mass", "radius"] },
			orbit: { period: { m: 500, e: 0, unit: "earthDay" }, eccentricity: { m: 0, e: 0 }, pinned: ["period"] },
			spin: { solarDay: { m: 30, e: 0, unit: "h" }, pinned: ["solarDay"] },
		}),
	);
	files = withFile(
		files,
		`calendars/${THIRTIAN}.json`,
		JSON.stringify({
			uuid: THIRTIAN,
			type: "calendar",
			version: v,
			name: "Thirtian",
			kind: "solar",
			intercalation: "rules",
			body: THIRTY,
			epoch: 0,
			epochYear: 1,
			epochWeekday: 0,
			yearNumbering: { kind: "astronomical" },
			range: { minYear: -9999, maxYear: 9999 },
			months: [1, 2, 3, 4].map((n) => ({ id: uuid(610 + n), name: `M${n}`, length: 100 })),
			weekdays: ["A", "B", "C", "D", "E"],
			leapRules: [],
		} satisfies Record<string, unknown> & Partial<CalendarDraft>),
	);
	files = editJson(files, "timeline.json", (t) => (t["calendars"] = [GREGORIAN, THIRTIAN]));
	const h = new Harness();
	h.open(files);
	return h;
}

function viewOf(h: Harness, id: Uuid): CalendarView {
	return (h.q("calendar.compiled", { calendar: id }) as CompiledCalendarData).view as unknown as CalendarView;
}

describe("calendars on different worlds", () => {
	it("give one instant a date in each, with each world's day", () => {
		const h = twoWorlds();
		const info = h.q("timeline.info", {});
		expect(info.calendars.map((c) => [c.name, c.day])).toEqual([
			["Gregorian", D],
			["Thirtian", 30 * 3600],
		]);
		const greg = viewOf(h, GREGORIAN);
		const thirtian = viewOf(h, THIRTIAN);
		expect(thirtian.clock).toEqual({ epoch: 0, dayNs: 30 * 3600 * 1e9 });
		// Year 2, M1 6, at 06:00 local time: 405 days of 30 hours and a quarter of a day (a local
		// hour is a 24th of the day, 75 minutes here), and half a local hour more.
		const t = 405 * 30 * 3600 + 30 * 3600 / 4 + 2250;
		expect(formatInstant(thirtian, t).text).toBe("2 M1 6 06:30");
		const utc = new Date(t * 1000);
		const pad = (n: number) => String(n).padStart(2, "0");
		const month = utc.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
		expect(formatInstant(greg, t).text).toBe(`${utc.getUTCFullYear()} AD ${month} ${utc.getUTCDate()} ${pad(utc.getUTCHours())}:${pad(utc.getUTCMinutes())}`);
		// Entering that date and time on Thirty gives the instant back, to the minute.
		expect(inputInstant(thirtian, { era: null, n: 2, month: 0, day: 6 }, { hours: 6, minutes: 0 })).toEqual({ ok: true, t: t - 2250 });
	});

	it("ticks each calendar at its own day starts", () => {
		const h = twoWorlds();
		const r = h.q("calendar.ticks", { calendar: THIRTIAN, from: 0, to: 1000 * 30 * 3600, granularity: { unit: "year", step: 1 } });
		expect(r.ticks.map((k) => [k.t, k.label])).toEqual([
			[0, "1"],
			[400 * 30 * 3600, "2"],
			[800 * 30 * 3600, "3"],
		]);
	});

	it("refuses a calendar kept on a world without a day of its own", () => {
		const h = twoWorlds();
		const draft = { ...h.q("entity.get", { ids: [THIRTY] })[0]! } as Record<string, unknown>;
		for (const k of ["uuid", "type", "version"]) delete draft[k];
		const r = h.cmd("body.edit", { body: THIRTY, draft: { ...draft, spin: { mode: "locked" } } as never, mode: "keepMoments" });
		expect(r).toMatchObject({ status: "rejected", reason: "invalidCalendar", subjects: [THIRTIAN] });
	});
});

describe("view.setDisplay", () => {
	it("saves the calendar each view shows, or the counter, as one undo step", () => {
		const h = twoWorlds();
		expect(h.cmd("view.setDisplay", { view: "astronomy", calendar: THIRTIAN }).status).toBe("committed");
		expect(h.cmd("view.setDisplay", { view: "timeline", calendar: null }).status).toBe("committed");
		expect(h.q("timeline.info", {}).display).toEqual({ timeline: null, astronomy: THIRTIAN, wiki: null });
		expect(h.batch().writes.map((w) => w.path)).toContain("view.json");
		h.cmd("history.undo", {});
		expect(h.q("timeline.info", {}).display).toEqual({ timeline: GREGORIAN, astronomy: THIRTIAN, wiki: GREGORIAN });
		expect(() => h.cmd("view.setDisplay", { view: "timeline", calendar: uuid(999) })).toThrow(/not a calendar/);
		expect(() => h.cmd("view.setDisplay", { view: "maps" as never, calendar: null })).toThrow(/view must be/);
	});

	it("shows the counter for a display calendar that is gone", () => {
		const h = new Harness();
		h.open(editJson(readFixture("minimal"), "view.json", (v) => (v["display"] = { timeline: uuid(999), astronomy: GREGORIAN })));
		expect(h.q("timeline.info", {}).display).toEqual({ timeline: null, astronomy: GREGORIAN, wiki: null });
	});
});
