import { describe, expect, it } from "vitest";
import type { CalendarTicks, CompiledCalendarData } from "@lorebat/protocol";
import {
	BAD_ALIGNMENT,
	BAD_INTERCALARY_ORDER,
	BAD_MONTH_LENGTH,
	BAD_RULE,
	BAD_STRUCTURE,
	BAD_WEEKDAYS,
	compile,
	dateToDay,
	dayToDate,
	monthLength,
	OK,
	rangeDays,
	ticks,
	weekday,
	yearLength,
	yearStart,
	type CalendarView,
	type Granularity,
} from "../src/kernels/calendar/index.js";
import { compileEntity, namesFromEntity, specFromEntity } from "../src/model/calendars.js";
import { loadProject } from "../src/index.js";
import type { Entity } from "../src/io/load.js";
import { goldenFiles, loadGolden } from "./golden/calendar.js";
import { editJson, readFixture, uuid } from "./helpers.js";
import { Harness } from "./harness.js";

const CALENDAR = uuid(10);
const ADA_ARTICLE = uuid(21);

function viewOf(file: string): CalendarView {
	const g = loadGolden(file);
	const r = compileEntity(g.calendar, g.timeline, g.sky);
	if (!r.ok) throw new Error(r.message);
	return { tables: r.tables, names: namesFromEntity(g.calendar, (ev) => (g.events.has(ev) ? g.events.get(ev)! * 86_400 : null), r.clock), clock: r.clock };
}

/** The status compiling a golden calendar gives after `edit`. */
function statusAfter(file: string, edit: (c: Record<string, unknown>) => void): number | string {
	const g = loadGolden(file);
	const cal = structuredClone(g.calendar) as Entity;
	edit(cal);
	const spec = specFromEntity(cal, g.timeline, g.sky);
	if (!spec.ok) return spec.message;
	return compile(spec.spec).status;
}

describe("Gregorian against Date.UTC", () => {
	it("agrees on 20,000 random days of the span", () => {
		const c = viewOf("gregorian.json").tables;
		let seed = 12345;
		const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
		const out = [0, 0, 0];
		for (let i = 0; i < 20000; i++) {
			const day = Math.floor(-719162 + rand() * (2932896 + 719162));
			const d = new Date(day * 86400000);
			dayToDate(c, day, out);
			expect(out).toEqual([d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]);
			// Monday is weekday 0; getUTCDay counts from Sunday.
			expect(weekday(c, day)).toBe((d.getUTCDay() + 6) % 7);
		}
	});
});

describe("sweeps", () => {
	for (const file of goldenFiles()) {
		it(`${file}: round-trips and stays monotonic across years and at the range edges`, () => {
			const { tables: c } = viewOf(file);
			const [first, last] = rangeDays(c);
			const windows = [
				[first, first + 20 * 400],
				[last - 20 * 400, last],
				[Math.max(first, c.epochDay - 10 * 400), Math.min(last, c.epochDay + 10 * 400)],
			];
			const out = [0, 0, 0];
			for (const [a, b] of windows) {
				let prev = [-Infinity, 0, 0];
				for (let day = a!; day <= b!; day++) {
					dayToDate(c, day, out);
					expect(dateToDay(c, out[0]!, out[1]!, out[2]!)).toBe(day);
					const [y, m, d] = out as [number, number, number];
					const [py, pm, pd] = prev as [number, number, number];
					expect(y > py || (y === py && (m > pm || (m === pm && d > pd)))).toBe(true);
					prev = [y, m, d];
				}
			}
			for (let y = c.minYear; y <= Math.min(c.maxYear, c.minYear + 50); y++) {
				let sum = 0;
				for (let m = 0; m < c.monthCount; m++) sum += monthLength(c, y, m);
				expect(sum).toBe(yearLength(c, y));
			}
		});
	}
});

describe("computability", () => {
	it("accepts every golden calendar", () => {
		for (const file of goldenFiles()) expect(statusAfter(file, () => {})).toBe(OK);
	});
	it("rejects an epochWeekday outside the weekdays", () => {
		expect(statusAfter("gregorian.json", (c) => (c["epochWeekday"] = 7))).toBe(BAD_WEEKDAYS);
	});
	it("rejects a leap rule with an offset outside its period", () => {
		expect(statusAfter("gregorian.json", (c) => ((c["leapRules"] as { offset: number }[])[0]!.offset = 4))).toBe(BAD_RULE);
	});
	it("rejects a leap rule for a month it doesn't have", () => {
		expect(statusAfter("gregorian.json", (c) => ((c["leapRules"] as { month: string }[])[0]!.month = uuid(999)))).toMatch(/not one of its months/);
	});
	it("rejects a month that a rule makes too short", () => {
		expect(statusAfter("gregorian.json", (c) => ((c["leapRules"] as { days: number }[])[1]!.days = -40))).toBe(BAD_MONTH_LENGTH);
	});
	it("rejects solar mean months longer than the year", () => {
		expect(statusAfter("even.json", (c) => ((c["months"] as { length: number }[])[0]!.length = 40))).toBe(BAD_STRUCTURE);
	});
	it("rejects an aligned epoch with no cycle instant", () => {
		expect(statusAfter("crescent-aligned.json", (c) => (c["epoch"] = 7 * 86_400))).toMatch(/begins no day it can start on/);
		expect(statusAfter("tide-aligned.json", (c) => (c["epoch"] = 36 * 86_400))).toMatch(/begins no day it can start on/);
		expect(BAD_ALIGNMENT).toBeGreaterThan(0);
	});
	it("rejects an intercalary month attached previous after one attached next", () => {
		// Midwinter (next) at the end of a year, then Yule (previous) at the start of the next.
		expect(
			statusAfter("reckoning.json", (c) => {
				const months = c["months"] as { attach?: string }[];
				months[0]!.attach = "previous";
				months[months.length - 1]!.attach = "next";
			}),
		).toBe(BAD_INTERCALARY_ORDER);
	});
	it("rejects bodies that give no year or month", () => {
		// uuid(900) is the Sun, 901 Earth and 902 the Moon.
		expect(statusAfter("gregorian.json", (c) => (c["body"] = uuid(902)))).toMatch(/follows Moon, which doesn't orbit a star/);
		expect(statusAfter("gregorian.json", (c) => (c["body"] = uuid(999)))).toMatch(/not a body of the project/);
		expect(statusAfter("crescent.json", (c) => (c["satellite"] = uuid(901)))).toMatch(/Earth, which doesn't orbit a body that orbits a star/);
		expect(statusAfter("tide.json", (c) => (c["body"] = uuid(900)))).toMatch(/Sun, which doesn't orbit a star/);
	});
	it("rejects a satellite that doesn't orbit the calendar's body", () => {
		expect(statusAfter("crescent.json", (c) => (c["body"] = uuid(901)))).toBe(OK);
		expect(statusAfter("crescent.json", (c) => {
			c["body"] = uuid(901);
			c["satellite"] = uuid(901);
		})).toMatch(/doesn't orbit Earth/);
	});
});

describe("loading", () => {
	const fatal = (files = readFixture("minimal")) => {
		const r = loadProject(files);
		return r.ok ? [] : r.kind === "invalidProject" ? r.problems.map((p) => p.code) : [r.kind];
	};
	it("opens the fixture", () => {
		expect(fatal()).toEqual([]);
	});
	it("refuses a calendar that can't be computed", () => {
		expect(fatal(editJson(readFixture("minimal"), `calendars/${CALENDAR}.json`, (c) => (c["epochWeekday"] = 9)))).toEqual(["calendar"]);
	});
	it("refuses a calendar the timeline doesn't list, and a listed one that doesn't exist", () => {
		expect(fatal(editJson(readFixture("minimal"), "timeline.json", (t) => (t["calendars"] = [uuid(11)])))).toEqual(["calendar", "calendar"]);
	});
	it("refuses a span with min after max", () => {
		expect(fatal(editJson(readFixture("minimal"), "timeline.json", (t) => (t["span"] = { min: 10, max: 0 })))).toEqual(["calendar"]);
	});
});

describe("ticks", () => {
	const greg = viewOf("gregorian.json");
	const at = (v: CalendarView, from: number, to: number, g: Granularity) => ticks(v, from, to, g)!;
	it("gives months, with the year's first month major", () => {
		const t = at(greg, 19723, 19723 + 365, { unit: "month", step: 1 });
		expect(t.map((x) => x.label)).toEqual(["2024 AD Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
		expect(t.filter((x) => x.major).length).toBe(1);
		expect(t[1]!.day).toBe(19723 + 31);
	});
	it("steps months by quarter", () => {
		const t = at(greg, 19723, 19723 + 365, { unit: "month", step: 3 });
		expect(t.map((x) => x.label)).toEqual(["2024 AD Jan", "Apr", "Jul", "Oct"]);
	});
	it("steps years on displayed numbers, and always ticks the first year of an era", () => {
		const t = at(greg, -719162, -719162 + 365 * 25, { unit: "year", step: 10 });
		expect(t.map((x) => x.label)).toEqual(["1 AD", "10 AD", "20 AD"]);
		const g2 = at(greg, 0, 366 * 100, { unit: "year", step: 50 });
		expect(g2.map((x) => [x.label, x.major])).toEqual([
			["2000 AD", true],
			["2050 AD", false],
		]);
	});
	it("ticks named eras where they begin", () => {
		const eras = viewOf("gregorian-eras.json");
		const t = at(eras, 6000, 8000, { unit: "year", step: 100 });
		expect(t).toEqual([{ day: 6947, label: "Heisei 1", major: true }]);
	});
	it("ticks intercalary months at step 1 only", () => {
		const r = viewOf("reckoning.json");
		const one = at(r, 1460, 1460 + 365, { unit: "month", step: 1 }).map((x) => x.label);
		expect(one[0]).toBe("4 Yule");
		expect(one).toContain("Frostmonth");
		expect(one).toContain("Midsummer");
		expect(one).toContain("Midwinter");
		const six = at(r, 1460, 1460 + 365, { unit: "month", step: 6 }).map((x) => x.label);
		expect(six).toEqual(["4 Yule", "Frostmonth", "Haymonth"]);
	});
	it("gives weeks starting on the first weekday", () => {
		const t = at(greg, 20479, 20479 + 27, { unit: "week", step: 1 });
		expect(t.map((x) => x.label)).toEqual(["Jan 26", "Feb 2", "Feb 9", "Feb 16"]);
		expect(t.map((x) => x.major)).toEqual([true, false, false, false]);
	});
	it("gives days, dropping a tick crowded against the next month", () => {
		const t = at(greg, 20484, 20484 + 30, { unit: "day", step: 10 });
		expect(t.map((x) => x.label)).toEqual(["Feb 1", "11", "21", "Mar 1"]);
		const crowd = at(greg, 20454, 20454 + 31, { unit: "day", step: 10 }).map((x) => x.label);
		expect(crowd).toEqual(["2026 AD Jan 1", "11", "21", "Feb 1"]); // Jan 31 is dropped
	});
	it("stays inside the range and the span", () => {
		const r = viewOf("reckoning.json");
		const [, last] = rangeDays(r.tables);
		const t = at(r, last - 100, last + 1000, { unit: "month", step: 1 });
		expect(t.every((x) => x.day <= last)).toBe(true);
		expect(at(r, last + 10, last + 1000, { unit: "year", step: 1 })).toEqual([]);
	});
	it("refuses more than the limit", () => {
		expect(ticks(greg, -719162, 2932896, { unit: "day", step: 1 })).toBeNull();
	});
	it("matches yearStart for every year tick", () => {
		const t = at(greg, 0, 3650, { unit: "year", step: 1 });
		expect(t.map((x) => x.day)).toEqual(Array.from({ length: 10 }, (_, i) => yearStart(greg.tables, 1970 + i)));
	});
});

const D = 86_400;

describe("queries", () => {
	it("calendar.ticks returns ticks and the range edges", () => {
		const h = new Harness();
		h.open();
		const r = h.q("calendar.ticks", { calendar: CALENDAR, from: 19723 * D, to: (19723 + 60) * D, granularity: { unit: "month", step: 1 } }) as CalendarTicks;
		expect(r.ticks.map((t) => t.label)).toEqual(["2024 AD January", "February", "March"]);
		expect(r.ticks[1]!.t).toBe((19723 + 31) * D);
		expect(r).toMatchObject({ before: null, after: null, calendarName: "Gregorian" });
		const edge = h.q("calendar.ticks", { calendar: CALENDAR, from: -719200 * D, to: -719000 * D, granularity: { unit: "year", step: 1 } }) as CalendarTicks;
		expect(edge.before).toBe(-719162 * D - 1);
	});
	it("calendar.ticks rejects bad arguments", () => {
		const h = new Harness();
		h.open();
		const bad = (args: unknown) => h.send({ kind: "query", name: "calendar.ticks", args });
		expect(bad({ calendar: CALENDAR, from: 0, to: 10, granularity: { unit: "month", step: 4 } }).ok).toBe(false);
		expect(bad({ calendar: uuid(30), from: 0, to: 10, granularity: { unit: "day", step: 1 } }).ok).toBe(false);
		expect(bad({ calendar: CALENDAR, from: 10, to: 0, granularity: { unit: "day", step: 1 } }).ok).toBe(false);
		expect(bad({ calendar: CALENDAR, from: -719162 * D, to: 2932896 * D, granularity: { unit: "day", step: 1 } }).ok).toBe(false);
	});
	it("calendar.compiled gives the tables, and keeps its key across unrelated edits", () => {
		const h = new Harness();
		h.open();
		const a = h.q("calendar.compiled", { calendar: CALENDAR }) as CompiledCalendarData;
		expect(a.view.tables.yearStart).toBeInstanceOf(Int32Array);
		expect(a.view.names.months[0]!.name).toBe("January");
		expect(a.view.clock).toEqual({ epoch: 0, dayNs: 86_400e9 });
		const out = [0, 0, 0];
		dayToDate(a.view.tables, 11016, out);
		expect(out).toEqual([2000, 1, 29]);
		h.cmd("article.setBody", { article: ADA_ARTICLE, body: "Changed." });
		const b = h.q("calendar.compiled", { calendar: CALENDAR }) as CompiledCalendarData;
		expect(b.key).toBe(a.key);
		expect(b.view.tables).toBe(a.view.tables);
	});
});
