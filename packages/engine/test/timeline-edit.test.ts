import { describe, expect, it } from "vitest";
import type { BodyDraft, CommandResult, EntityData, TimePoint, Uuid } from "@lorebat/protocol";
import { dayToDate, type CompiledCalendar } from "../src/kernels/calendar/index.js";
import { editJson, readFixture, uuid, withFile } from "./helpers.js";
import { Harness } from "./harness.js";

const VIEW = uuid(5);
const GREGORIAN = uuid(10);
const EARTH = uuid(11);
const MOON = uuid(12);
const SUN = uuid(14);
const WEDDING = uuid(42);
/** A mean lunar calendar following the Moon, added to the fixture. */
const LUNAR = uuid(17);

function lunarCalendar(): string {
	return JSON.stringify({
		uuid: LUNAR,
		type: "calendar",
		version: { major: 0, minor: 0, patch: 7 },
		name: "Moons",
		kind: "lunar",
		intercalation: "mean",
		satellite: MOON,
		epochDay: 10962,
		epochYear: 1,
		epochWeekday: 0,
		yearNumbering: { kind: "astronomical" },
		range: { minYear: -3000, maxYear: 9000 },
		months: Array.from({ length: 12 }, (_, i) => ({ id: uuid(500 + i), name: `Moon ${i + 1}` })),
		weekdays: ["One", "Two", "Three", "Four", "Five", "Six", "Seven"],
		leapRules: [],
	});
}

function opened(withLunar = false): Harness {
	let files = readFixture("minimal");
	if (withLunar) {
		files = withFile(files, `calendars/${LUNAR}.json`, lunarCalendar());
		files = editJson(files, "timeline.json", (t) => (t["calendars"] = [GREGORIAN, LUNAR]));
	}
	const h = new Harness();
	h.open(files);
	return h;
}

function get(h: Harness, id: Uuid): EntityData {
	const [e] = h.q("entity.get", { ids: [id] });
	if (!e) throw new Error(`no ${id}`);
	return e;
}

function startDay(h: Harness, id: Uuid): number {
	const p = get(h, id)["start"] as TimePoint;
	if (p.state !== "exact") throw new Error(`${id} is not exact`);
	return p.day;
}

function date(h: Harness, calendar: Uuid, day: number): number[] {
	const out = [0, 0, 0];
	dayToDate(h.q("calendar.compiled", { calendar }).view.tables as unknown as CompiledCalendar, day, out);
	return out;
}

/** A body's stored fields as a draft. */
function draft(h: Harness, id: Uuid): BodyDraft {
	const fields: Record<string, unknown> = { ...get(h, id) };
	for (const k of ["uuid", "type", "version", "article"]) delete fields[k];
	return structuredClone(fields) as unknown as BodyDraft;
}

function committed(r: CommandResult): void {
	expect(r).toMatchObject({ status: "committed" });
}

describe("timeline.info", () => {
	it("gives each calendar's bodies, year and month, and the day length", () => {
		const h = opened(true);
		const info = h.q("timeline.info", {});
		expect(info.dayLengthMs).toBe(86_400_000);
		expect(info.home).toBe(EARTH);
		expect(info.calendars.map((c) => [c.name, c.mean, c.body, c.satellite, c.year, c.month])).toEqual([
			["Gregorian", false, EARTH, null, 365.2422, null],
			["Moons", true, null, MOON, null, 29.530589],
		]);
	});
});

describe("timeline.setSpan", () => {
	it("widens the span", () => {
		const h = opened();
		committed(h.cmd("timeline.setSpan", { minDay: -800000, maxDay: 2932896 }));
		expect(h.q("timeline.info", {}).span).toEqual({ minDay: -800000, maxDay: 2932896 });
		expect(h.batch().writes.map((w) => w.path)).toContain("timeline.json");
	});

	it("refuses a reversed span or one past the sentinels", () => {
		const h = opened();
		expect(h.cmd("timeline.setSpan", { minDay: 10, maxDay: 9 })).toMatchObject({ status: "rejected", reason: "invalidSpan" });
		expect(h.cmd("timeline.setSpan", { minDay: -2147483648, maxDay: 0 })).toMatchObject({ status: "rejected", reason: "invalidSpan" });
	});

	it("asks before leaving dates outside, then makes them indeterminate and clamps the cursors", () => {
		const h = opened();
		const asked = h.cmd("timeline.setSpan", { minDay: 9500, maxDay: 2932896 });
		expect(asked.status).toBe("needsConfirmation");
		if (asked.status !== "needsConfirmation") return;
		expect(asked.prompt.kind).toBe("shrinkRange");
		expect(asked.prompt.subjects).toContain(WEDDING);
		expect(h.q("timeline.info", {}).span.minDay).toBe(-719162);
		committed(h.cmd("timeline.setSpan", { minDay: 9500, maxDay: 2932896, token: asked.token }));
		expect(get(h, WEDDING)["start"]).toEqual({ state: "indeterminate", dir: "past" });
		expect((get(h, VIEW)["cursors"] as { current: number }).current).toBeGreaterThanOrEqual(9500);
	});

	it("is one undo step", () => {
		const h = opened();
		committed(h.cmd("timeline.setSpan", { minDay: -800000, maxDay: 2932896 }));
		committed(h.cmd("history.undo", {}));
		expect(h.q("timeline.info", {}).span.minDay).toBe(-719162);
	});
});

describe("calendars following bodies", () => {
	it("edits a body only rules calendars follow without moving anything", () => {
		const h = opened();
		const before = startDay(h, WEDDING);
		const earth = draft(h, EARTH);
		earth.orbit!.period = { m: 36525, e: -2, unit: "earthDay" };
		committed(h.cmd("body.edit", { body: EARTH, draft: earth }));
		expect(h.q("timeline.info", {}).calendars[0]!.year).toBe(365.25);
		expect(startDay(h, WEDDING)).toBe(before);
	});

	it("takes the day from the home world", () => {
		const h = opened();
		const earth = draft(h, EARTH);
		earth.spin!.solarDay = { m: 25, e: 0, unit: "h" };
		committed(h.cmd("body.edit", { body: EARTH, draft: earth }));
		const info = h.q("timeline.info", {});
		expect(info.dayLengthMs).toBe(90_000_000);
		expect(info.calendars[0]!.year).toBeCloseTo((365.2422 * 24) / 25, 9);
		committed(h.cmd("timeline.setHome", { body: null }));
		expect(h.q("timeline.info", {}).dayLengthMs).toBe(86_400_000);
	});

	it("refuses to delete or move a body a calendar follows", () => {
		const h = opened(true);
		expect(h.cmd("body.delete", { body: EARTH })).toMatchObject({ status: "rejected", reason: "inUse", subjects: [EARTH, GREGORIAN, LUNAR] });
		expect(h.cmd("body.delete", { body: MOON })).toMatchObject({ status: "rejected", reason: "inUse", subjects: [MOON, LUNAR] });
		expect(h.cmd("body.setParent", { body: MOON, parent: SUN, mode: "keepMoments" })).toMatchObject({ status: "rejected", reason: "invalidCalendar", subjects: [LUNAR] });
	});

	it("asks for a mode when a mean calendar moves", () => {
		const h = opened(true);
		const moon = draft(h, MOON);
		moon.orbit!.period = { m: 27, e: 0, unit: "earthDay" };
		expect(h.cmd("body.edit", { body: MOON, draft: moon })).toMatchObject({ status: "rejected", reason: "needsMode", subjects: [LUNAR] });
		const earth = draft(h, EARTH);
		earth.spin!.solarDay = { m: 25, e: 0, unit: "h" };
		expect(h.cmd("body.edit", { body: EARTH, draft: earth })).toMatchObject({ status: "rejected", reason: "needsMode", subjects: [LUNAR] });
		// The Moon's name changes no cycle.
		committed(h.cmd("body.edit", { body: MOON, draft: { ...draft(h, MOON), name: "Luna" } }));
	});

	it("keeps moments: the mean calendar is re-snapped onto its new month and days stay", () => {
		const h = opened(true);
		const before = startDay(h, WEDDING);
		const moon = draft(h, MOON);
		// Three days later in the Moon's orbit: its new moons come three days earlier.
		moon.orbit!.epochDay = 10965;
		committed(h.cmd("body.edit", { body: MOON, draft: moon, mode: "keepMoments" }));
		expect(startDay(h, WEDDING)).toBe(before);
		expect(get(h, LUNAR)["epochDay"]).not.toBe(10962);
		expect(h.q("calendar.compiled", { calendar: LUNAR })).toBeTruthy();
	});

	it("keeps labels: dates in the first mean calendar that moved are kept", () => {
		const h = opened(true);
		const label = date(h, LUNAR, startDay(h, WEDDING));
		const moon = draft(h, MOON);
		moon.orbit!.period = { m: 27, e: 0, unit: "earthDay" };
		committed(h.cmd("body.edit", { body: MOON, draft: moon, mode: "keepLabels" }));
		expect(startDay(h, WEDDING)).not.toBe(9000);
		expect(date(h, LUNAR, startDay(h, WEDDING))).toEqual(label);
	});
});
