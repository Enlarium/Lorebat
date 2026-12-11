import { describe, expect, it } from "vitest";
import type { CalendarDraft, CommandResult, EntityData, TimePoint, Uuid } from "@lorebat/protocol";
import { dayToDate, type CompiledCalendar } from "../src/kernels/calendar/index.js";
import { readFixture, uuid, withFile } from "./helpers.js";
import { Harness } from "./harness.js";
import { eventFile } from "./store-helpers.js";

const GREGORIAN = uuid(10);
const WEDDING = uuid(40 + 2);
const FAIR_RULE = uuid(60);
const VIEW = uuid(5);
const JAN = "00000000-0000-4000-8000-000000000101";
const FEB = "00000000-0000-4000-8000-000000000102";
/** 2000 Jan 31 and 2000 Feb 10, added to the fixture. */
const JAN31 = uuid(310);
const FEB10 = uuid(311);
/** Gregorian days are 86 400 s from t = 0. */
const D = 86_400;

function opened(): Harness {
	let files = readFixture("minimal");
	files = withFile(files, `events/${JAN31}.json`, eventFile(JAN31, "Jan 31", 10987 * D));
	files = withFile(files, `events/${FEB10}.json`, eventFile(FEB10, "Feb 10", 10997 * D));
	const h = new Harness();
	h.open(files);
	return h;
}

function get(h: Harness, id: Uuid): EntityData {
	const [e] = h.q("entity.get", { ids: [id] });
	if (!e) throw new Error(`no ${id}`);
	return e;
}

function draftOf(h: Harness, id: Uuid = GREGORIAN): CalendarDraft {
	const fields: Record<string, unknown> = structuredClone(get(h, id));
	for (const k of ["uuid", "type", "version"]) delete fields[k];
	return fields as unknown as CalendarDraft;
}

function tables(h: Harness, id: Uuid = GREGORIAN): CompiledCalendar {
	return h.q("calendar.compiled", { calendar: id }).view.tables as unknown as CompiledCalendar;
}

/** (year, month index, day) of an instant in a Gregorian-day calendar with its epoch at t = 0. */
function date(c: CompiledCalendar, t: number): number[] {
	const out = [0, 0, 0];
	dayToDate(c, Math.floor(t / D), out);
	return out;
}

function startT(h: Harness, id: Uuid): number {
	const p = get(h, id)["start"] as TimePoint;
	if (p.state !== "exact") throw new Error(`${id} is not exact`);
	return p.t;
}

/** Inserts a 30-day month after February. */
function withSmarch(d: CalendarDraft): CalendarDraft {
	d.months.splice(2, 0, { id: uuid(150), name: "Smarch", length: 30 });
	return d;
}

function committed(r: CommandResult): void {
	expect(r.status).toBe("committed");
}

describe("calendar.edit", () => {
	it("keeps moments: no stored instant changes", () => {
		const h = opened();
		const before = startT(h, WEDDING);
		committed(h.cmd("calendar.edit", { calendar: GREGORIAN, value: withSmarch(draftOf(h)), mode: "keepMoments" }));
		expect(startT(h, WEDDING)).toBe(before);
		expect((get(h, GREGORIAN)["months"] as unknown[]).length).toBe(13);
	});

	it("keeps labels: events, recurrences and cursors keep their dates", () => {
		const h = opened();
		const old = tables(h);
		const wedding = date(old, startT(h, WEDDING));
		const fair = date(old, startT(h, FAIR_RULE));
		const cursor = date(old, (get(h, VIEW)["cursors"] as { current: number }).current);
		committed(h.cmd("calendar.edit", { calendar: GREGORIAN, value: withSmarch(draftOf(h)), mode: "keepLabels" }));
		const next = tables(h);
		// August is the eighth month before, the ninth after; the date is otherwise the same.
		const shift = ([y, m, d]: number[]) => [y, m! >= 2 ? m! + 1 : m, d];
		expect(date(next, startT(h, WEDDING))).toEqual(shift(wedding));
		expect(date(next, startT(h, FAIR_RULE))).toEqual(shift(fair));
		expect(date(next, (get(h, VIEW)["cursors"] as { current: number }).current)).toEqual(shift(cursor));
		expect(startT(h, WEDDING)).not.toBe(9000 * D);
	});

	it("keeps labels through a reorder, matching months by id", () => {
		const h = opened();
		const d = draftOf(h);
		[d.months[0], d.months[1]] = [d.months[1]!, d.months[0]!];
		committed(h.cmd("calendar.edit", { calendar: GREGORIAN, value: d, mode: "keepLabels" }));
		// January is now the second month.
		expect(date(tables(h), startT(h, JAN31))).toEqual([2000, 1, 31]);
	});

	it("falls back to the month's last day, and a deleted month to the end of the one before", () => {
		const h = opened();
		const d = draftOf(h);
		d.months[0]!.length = 30;
		d.months = d.months.filter((m) => m.id !== FEB);
		d.leapRules = [];
		committed(h.cmd("calendar.edit", { calendar: GREGORIAN, value: d, mode: "keepLabels" }));
		const c = tables(h);
		expect(date(c, startT(h, JAN31))).toEqual([2000, 0, 30]);
		expect(date(c, startT(h, FEB10))).toEqual([2000, 0, 30]);
		expect((get(h, GREGORIAN)["months"] as { id: Uuid }[])[0]!.id).toBe(JAN);
	});

	it("asks before moving dates outside the span, then makes them indeterminate", () => {
		const h = opened();
		const d = draftOf(h);
		d.epochYear = 4970;
		const asked = h.cmd("calendar.edit", { calendar: GREGORIAN, value: d, mode: "keepLabels" });
		expect(asked.status).toBe("needsConfirmation");
		if (asked.status !== "needsConfirmation") return;
		expect(asked.prompt.kind).toBe("shrinkRange");
		expect(asked.prompt.subjects).toContain(WEDDING);
		// Nothing changed while asking.
		expect(startT(h, WEDDING)).toBe(9000 * D);
		committed(h.cmd("calendar.edit", { calendar: GREGORIAN, value: d, mode: "keepLabels", token: asked.token }));
		expect(get(h, WEDDING)["start"]).toEqual({ state: "indeterminate", dir: "past" });
		// A bounded point whose two ends fall out collapses.
		expect(get(h, uuid(44))["start"]).toEqual({ state: "indeterminate", dir: "past" });
		expect((get(h, VIEW)["cursors"] as { current: number }).current).toBe(-719162 * D);
	});

	it("undoes in one step", () => {
		const h = opened();
		const before = { cal: get(h, GREGORIAN), wedding: get(h, WEDDING), view: get(h, VIEW) };
		committed(h.cmd("calendar.edit", { calendar: GREGORIAN, value: withSmarch(draftOf(h)), mode: "keepLabels" }));
		committed(h.cmd("history.undo", {}));
		expect({ cal: get(h, GREGORIAN), wedding: get(h, WEDDING), view: get(h, VIEW) }).toEqual(before);
	});

	it("refuses a calendar that isn't valid or can't be computed", () => {
		const h = opened();
		const noWeek = draftOf(h);
		noWeek.weekdays = [];
		expect(h.cmd("calendar.edit", { calendar: GREGORIAN, value: noWeek, mode: "keepMoments" })).toMatchObject({ status: "rejected", reason: "invalidCalendar" });
		const badRule = draftOf(h);
		badRule.leapRules = [{ every: 4, offset: 0, month: uuid(999), days: 1 }];
		expect(h.cmd("calendar.edit", { calendar: GREGORIAN, value: badRule, mode: "keepMoments" })).toMatchObject({ status: "rejected", reason: "invalidCalendar" });
		const mean = { ...draftOf(h), intercalation: "mean" as const };
		expect(h.cmd("calendar.edit", { calendar: GREGORIAN, value: mean, mode: "keepMoments" })).toMatchObject({ status: "rejected" });
	});

	it("does nothing when nothing changed", () => {
		const h = opened();
		const r = h.cmd("calendar.edit", { calendar: GREGORIAN, value: draftOf(h), mode: "keepLabels" });
		expect(r).toMatchObject({ status: "committed", changed: [] });
	});
});

describe("calendar.create and calendar.delete", () => {
	it("creates a default calendar and a copy with fresh month ids", () => {
		const h = opened();
		const plain = h.cmd("calendar.create", { name: "Reckoning" });
		committed(plain);
		const copy = h.cmd("calendar.create", { name: "Copy", template: GREGORIAN });
		committed(copy);
		const info = h.q("timeline.info", {});
		expect(info.calendars.map((c) => c.name)).toEqual(["Gregorian", "Reckoning", "Copy"]);
		if (copy.status !== "committed") return;
		const c = get(h, copy.created[0]!);
		const ids = (c["months"] as { id: Uuid }[]).map((m) => m.id);
		expect(ids).not.toContain(FEB);
		expect((c["leapRules"] as { month: Uuid }[]).every((r) => ids.includes(r.month))).toBe(true);
		expect(date(tables(h, c.uuid), 11016 * D)).toEqual([2000, 1, 29]);
	});

	it("refuses to delete the last calendar or one in use, and deletes others", () => {
		const h = opened();
		expect(h.cmd("calendar.delete", { calendar: GREGORIAN })).toMatchObject({ status: "rejected", reason: "lastCalendar" });
		const r = h.cmd("calendar.create", { name: "Reckoning" });
		if (r.status !== "committed") throw new Error("not created");
		expect(h.cmd("calendar.delete", { calendar: GREGORIAN })).toMatchObject({ status: "rejected", reason: "inUse", subjects: [GREGORIAN, FAIR_RULE] });
		// A view that displayed it goes back to the counter.
		committed(h.cmd("view.setDisplay", { view: "astronomy", calendar: r.created[0]! }));
		expect(h.q("timeline.info", {}).display).toEqual({ timeline: GREGORIAN, astronomy: r.created[0]!, wiki: GREGORIAN });
		committed(h.cmd("calendar.delete", { calendar: r.created[0]! }));
		expect(h.q("timeline.info", {}).calendars.map((c) => c.id)).toEqual([GREGORIAN]);
		expect(get(h, VIEW)["display"]).toEqual({ timeline: GREGORIAN, astronomy: null });
		// Created and deleted before any save: no file is written for it.
		expect(h.batch().writes.map((w) => w.path)).not.toContain(`calendars/${r.created[0]}.json`);
	});
});

describe("calendar.preview", () => {
	it("compiles a draft without storing it, or says what is wrong", () => {
		const h = opened();
		const ok = h.q("calendar.preview", { draft: withSmarch(draftOf(h)), calendar: GREGORIAN });
		expect(ok.ok).toBe(true);
		if (ok.ok) expect(ok.view.names.months.map((m) => m.name)).toContain("Smarch");
		expect((get(h, GREGORIAN)["months"] as unknown[]).length).toBe(12);
		const d = draftOf(h);
		d.months[1]!.name = "January";
		const bad = h.q("calendar.preview", { draft: d });
		expect(bad).toMatchObject({ ok: false });
		if (!bad.ok) expect(bad.problems[0]).toMatch(/two months named "January"/);
	});
});
