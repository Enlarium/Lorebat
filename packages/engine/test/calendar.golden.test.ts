// The calendar kernel's golden-vector suite: docs/format/calendars.md#worked-examples.
// Vectors that need the time-difference kernel are listed as todo.
import { describe, expect, it } from "vitest";
import { cycleOf, dateToDay, inputDate, dayToDate, formatDay, LUNISOLAR, monthLengthsAt, snapEpoch, SOLAR, weekday, yearStart, yearStartAt } from "../src/kernels/calendar/index.js";
import { regularPresent } from "../src/kernels/calendar/structure.js";
import { compileEntity, namesFromEntity } from "../src/model/calendars.js";
import { calendarCycles, type CycleField } from "../src/model/cycles.js";
import { goldenFiles, goldenTimeline, loadGolden } from "./golden/calendar.js";

// The golden bodies give exactly the cycles the vectors were written for.
describe("golden bodies", () => {
	it("give the mean tropical year and synodic month, at their reference instants", () => {
		const { bodyIds, sky } = goldenTimeline();
		const cal = { uuid: "golden", type: "calendar", kind: "lunisolar", body: bodyIds.get("Earth"), satellite: bodyIds.get("Moon") } as unknown as Parameters<typeof calendarCycles>[0];
		expect(sky.dayLengthMs).toBe(86_400_000);
		expect(calendarCycles(cal, sky)).toEqual({
			ok: true,
			sun: { lengthNano: 365242200000, epochDay: 11036, epochNano: 316000000 },
			moon: { lengthNano: 29530589000, epochDay: 10962, epochNano: 759700000 },
		});
	});
});

for (const file of goldenFiles()) {
	describe(`golden ${file}`, () => {
		const g = loadGolden(file);
		const compiled = compileEntity(g.calendar, g.timeline, g.sky);
		if (!compiled.ok) throw new Error(compiled.message);
		const c = compiled.tables;
		const spec = compiled.spec;
		const view = { tables: c, names: namesFromEntity(g.calendar, (ev) => g.events.get(ev) ?? null) };
		const lengthsOf = (y: number) => {
			const out = new Int32Array(spec.monthBase.length);
			monthLengthsAt(spec, y, out);
			return out;
		};
		const yearLength = (y: number) => lengthsOf(y).reduce((a, b) => a + b, 0);

		g.vectors.forEach((v, i) => {
			const name = `${i}: ${v.op} ${JSON.stringify(v)}`;
			if (v.op === "pending") {
				it.todo(v.what);
				return;
			}
			it(name, () => {
				switch (v.op) {
					case "date": {
						const [y, m, d] = v.date;
						const out = [0, 0, 0];
						dayToDate(c, v.day, out);
						expect(out).toEqual([y, g.monthIndex(m), d]);
						expect(dateToDay(c, y, g.monthIndex(m), d)).toBe(v.day);
						if (v.weekday) expect(view.names.weekdays[weekday(c, v.day)]).toBe(v.weekday);
						break;
					}
					case "invalidDate": {
						const [y, m, d] = v.date;
						expect(dateToDay(c, y, g.monthIndex(m), d)).toBeNaN();
						break;
					}
					case "yearStart":
						expect(yearStartAt(spec, v.year)).toBe(v.day);
						if (!Number.isNaN(yearStart(c, v.year))) expect(yearStart(c, v.year)).toBe(v.day);
						break;
					case "yearLength":
						expect(yearLength(v.year)).toBe(v.days);
						expect(yearStartAt(spec, v.year + 1) - yearStartAt(spec, v.year)).toBe(v.days);
						break;
					case "monthLengths":
						expect([...lengthsOf(v.year)]).toEqual(v.lengths);
						break;
					case "yearsWithLength": {
						const years = [];
						for (let y = v.from; y <= v.to; y++) if (yearLength(y) === v.length) years.push(y);
						expect(years).toEqual(v.years);
						break;
					}
					case "countYearsWithLength": {
						let n = 0;
						for (let y = v.from; y <= v.to; y++) if (yearLength(y) === v.length) n++;
						expect(n).toBe(v.count);
						break;
					}
					case "yearsWithMonths": {
						const years = [];
						for (let y = v.from; y <= v.to; y++) if (regularPresent(spec, lengthsOf(y)) === v.months) years.push(y);
						expect(years).toEqual(v.years);
						break;
					}
					case "display":
						expect(formatDay(view, v.day).text).toBe(v.text);
						break;
					case "input": {
						const [n, m, d] = v.date;
						const r = inputDate(view, { era: v.era, n, month: g.monthIndex(m), day: d });
						if (v.day !== undefined) expect(r).toEqual({ ok: true, day: v.day });
						else expect(r).toEqual({ ok: false, reason: v.error, ...(v.suggestion === undefined ? {} : { suggestion: v.suggestion }) });
						break;
					}
					case "snap": {
						const cycles = calendarCycles(g.calendar, g.sky);
						if (!cycles.ok) throw new Error(cycles.message);
						const asCycle = (cy: CycleField | null) => (cy ? cycleOf(cy.epochDay, cy.epochNano, cy.lengthNano) : null);
						const kind = spec.kind;
						const governing = asCycle(kind === SOLAR ? cycles.sun : cycles.moon)!;
						const a = snapEpoch(kind, governing, kind === LUNISOLAR ? asCycle(cycles.sun) : null, spec.yearStartRule, v.asked);
						expect(a).toEqual({ epochDay: v.epochDay, phaseNano: BigInt(v.phaseNano), deltaNano: BigInt(v.deltaNano) });
						break;
					}
				}
			});
		});
	});
}
