import { describe, expect, it } from "vitest";
import { compile, ON_OR_AFTER, SOLAR, type CalendarView, type Numbering } from "@lorebat/engine/calendar";
import { fieldsFromDay, formFromPoint, pointFromForm, validityProblem, type PointForm } from "../src/timeline/time-point-form.js";

/** Twelve months of 30 days, year 1 starting on day 0, weeks of 7 from day 0. */
function calendar(numbering: Numbering = { kind: "astronomical" }): CalendarView {
	const r = compile({
		kind: SOLAR,
		mean: false,
		epochDay: 0,
		epochYear: 1,
		epochWeekday: 0,
		weekdays: 7,
		minYear: -100,
		maxYear: 100,
		spanMin: -3600,
		spanMax: 3599,
		monthBase: new Int32Array(12).fill(30),
		monthFlags: new Uint8Array(12),
		rules: new Int32Array(0),
		leapMonth: -1,
		solarNano: 0n,
		lunarNano: 0n,
		phaseNano: 0n,
		deltaNano: 0n,
		yearStartRule: ON_OR_AFTER,
	});
	if (!r.compiled) throw new Error(`status ${r.status}`);
	const months = Array.from({ length: 12 }, (_, i) => ({ name: `M${i + 1}`, intercalary: false, leap: false, attach: "previous" as const }));
	return { tables: r.compiled, names: { calendarName: "Test", months, weekdays: ["A", "B", "C", "D", "E", "F", "G"], numbering } };
}

const v = calendar();

describe("time-point form", () => {
	it("shows a day as the calendar's fields and reads it back", () => {
		expect(fieldsFromDay(v, 0)).toEqual({ era: null, year: "1", month: 0, day: "1" });
		expect(fieldsFromDay(v, 395)).toEqual({ era: null, year: "2", month: 1, day: "6" });
		const f = formFromPoint(v, { state: "exact", day: 395 }, 0);
		expect(pointFromForm(v, f)).toEqual({ ok: true, point: { state: "exact", day: 395 } });
	});

	it("round-trips every state", () => {
		for (const p of [
			{ state: "unknown" as const },
			{ state: "indeterminate" as const, dir: "past" as const },
			{ state: "indeterminate" as const, dir: "future" as const },
			{ state: "bounded" as const, start: { state: "exact" as const, day: 10 }, end: { state: "exact" as const, day: 400 } },
			{ state: "bounded" as const, start: { state: "indeterminate" as const, dir: "past" as const }, end: { state: "exact" as const, day: 400 } },
		]) {
			expect(pointFromForm(v, formFromPoint(v, p, 0))).toEqual({ ok: true, point: p });
		}
	});

	it("explains what is wrong", () => {
		const f: PointForm = formFromPoint(v, { state: "exact", day: 0 }, 0);
		f.exact.day = "31";
		expect(pointFromForm(v, f)).toMatchObject({ ok: false, where: "exact", message: expect.stringMatching(/doesn't exist/) });
		f.exact.day = "x";
		expect(pointFromForm(v, f)).toMatchObject({ ok: false, message: "Enter a day." });
		// Year 11 is past the span (day 3599 is the last).
		f.exact.day = "1";
		f.exact.year = "11";
		expect(pointFromForm(v, f)).toMatchObject({ ok: false, message: expect.stringMatching(/Future/) });

		const range = formFromPoint(v, { state: "bounded", start: { state: "exact", day: 400 }, end: { state: "exact", day: 10 } }, 0);
		expect(pointFromForm(v, range)).toMatchObject({ ok: false, where: "range" });
		range.lo.kind = "future";
		expect(pointFromForm(v, range)).toMatchObject({ ok: false, where: "lo" });
	});

	it("uses eras and offers the right one", () => {
		const eras = calendar({ kind: "eras", before: null, eras: [{ startDay: 360, name: "New", firstYear: 1 }] });
		expect(fieldsFromDay(eras, 0)).toMatchObject({ era: null, year: "1" });
		expect(fieldsFromDay(eras, 360)).toMatchObject({ era: "New", year: "1" });
		const f = formFromPoint(eras, { state: "exact", day: 0 }, 0);
		f.exact.year = "3";
		// Year 3 without an era is after the era began: offered as New 2.
		expect(pointFromForm(eras, f)).toMatchObject({ ok: false, suggestion: 720, message: "That day is New 2 M1 1." });
	});

	it("checks that an event doesn't end before it starts", () => {
		expect(validityProblem({ state: "exact", day: 5 }, { state: "exact", day: 4 })).toMatch(/ends before/);
		expect(validityProblem({ state: "exact", day: 5 }, { state: "indeterminate", dir: "future" })).toBeNull();
		expect(validityProblem({ state: "indeterminate", dir: "future" }, { state: "indeterminate", dir: "future" })).toMatch(/start/);
		expect(validityProblem({ state: "unknown" }, { state: "exact", day: 1 })).toBeNull();
	});
});
