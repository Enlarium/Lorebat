// Calendars on the host side: from entities to the kernel's numeric spec, compiled tables
// cached per calendar, and names (with era boundaries resolved from events) per revision.
//
// Stored moments are instants (SI seconds); each calendar counts its own local days from its
// `epoch`, through its clock (kernels/time/clock.ts), so the spec's epochDay is always 0.
import type { Uuid } from "@lorebat/protocol";
import {
	F_ATTACH_NEXT,
	F_INTERCALARY,
	F_LEAP,
	LUNAR,
	LUNISOLAR,
	NEAREST,
	ON_OR_AFTER,
	ON_OR_BEFORE,
	OK,
	SOLAR,
	alignOn,
	compile,
	cycleOf,
	statusMessage,
	type CalendarNames,
	type CalendarSpec,
	type CalendarView,
	type CompiledCalendar,
	type Cycle,
	type Era,
	type Numbering,
} from "../kernels/calendar/index.js";
import type { Solution } from "../kernels/orbits/index.js";
import { dayOf, MAX_DAY, MIN_DAY, startOf, type Clock } from "../kernels/time/index.js";
import type { Entity } from "../io/load.js";
import { astronomy } from "./bodies.js";
import { calendarCycles, type CycleField } from "./cycles.js";
import type { Store } from "./store.js";

interface MonthField {
	id: Uuid;
	name: string;
	length?: number;
	intercalary?: boolean;
	leap?: boolean;
	attach?: "previous" | "next";
}

type YearNumberingField =
	| { kind: "astronomical" }
	| { kind: "era"; before: string; after: string }
	| { kind: "eras"; boundaries: { name: string; event: Uuid; firstYear?: number }[]; before?: string };

export type SpecResult = { ok: true; spec: CalendarSpec; clock: Clock } | { ok: false; message: string };

/** The timeline's span, SI seconds. */
export interface Span {
	min: number;
	max: number;
}

/** The local days whose first second lies in the span, clamped to the days the kernel represents. */
export function localSpan(clock: Clock, span: Span): [number, number] {
	let lo = dayOf(clock, span.min);
	if (startOf(clock, lo) < span.min) lo++;
	const hi = dayOf(clock, span.max);
	return [Math.min(MAX_DAY, Math.max(MIN_DAY, lo)), Math.min(MAX_DAY, Math.max(MIN_DAY, hi))];
}

/**
 * Turns a calendar entity into the kernel's spec, checking what the kernel can't see: ids, names
 * and the bodies it follows, whose cycles come from `sky`.
 */
export function specFromEntity(cal: Entity, timeline: Entity, sky: Solution): SpecResult {
	const no = (why: string): SpecResult => ({ ok: false, message: `calendar ${String(cal["name"])} ${why}` });
	const months = cal["months"] as MonthField[];
	const ids = new Map<Uuid, number>();
	const names = new Set<string>();
	for (const [i, m] of months.entries()) {
		if (ids.has(m.id)) return no(`has two months with id ${m.id}`);
		if (names.has(m.name)) return no(`has two months named ${JSON.stringify(m.name)}`);
		ids.set(m.id, i);
		names.add(m.name);
	}
	const kind = cal["kind"] === "solar" ? SOLAR : cal["kind"] === "lunar" ? LUNAR : LUNISOLAR;
	const mean = cal["intercalation"] === "mean";

	const cycles = calendarCycles(cal, sky);
	if (!cycles.ok) return no(cycles.message);
	const { sun, moon, clock } = cycles;

	const rules: number[] = [];
	for (const r of cal["leapRules"] as { every: number; offset: number; month: Uuid; days: number }[]) {
		const m = ids.get(r.month);
		if (m === undefined) return no(`has a leap rule for month ${r.month}, which is not one of its months`);
		rules.push(r.every, r.offset, m, r.days);
	}
	let leapMonth = -1;
	if (cal["leapMonth"] !== undefined) {
		const m = ids.get(cal["leapMonth"] as Uuid);
		if (m === undefined) return no(`names leapMonth ${String(cal["leapMonth"])}, which is not one of its months`);
		leapMonth = m;
	}
	const startRule = cal["yearStart"] === "nearest" ? NEAREST : cal["yearStart"] === "onOrBefore" ? ON_OR_BEFORE : ON_OR_AFTER;
	const range = cal["range"] as { minYear: number; maxYear: number };
	const [spanMin, spanMax] = localSpan(clock, timeline["span"] as Span);
	const spec: CalendarSpec = {
		kind,
		mean,
		epochDay: 0,
		epochYear: cal["epochYear"] as number,
		epochWeekday: cal["epochWeekday"] as number,
		weekdays: (cal["weekdays"] as string[]).length,
		minYear: range.minYear,
		maxYear: range.maxYear,
		spanMin,
		spanMax,
		monthBase: Int32Array.from(months, (m) => m.length ?? 0),
		monthFlags: Uint8Array.from(months, (m) => (m.intercalary ? F_INTERCALARY : 0) | (m.leap ? F_LEAP : 0) | (m.intercalary && m.attach === "next" ? F_ATTACH_NEXT : 0)),
		rules: Int32Array.from(rules),
		leapMonth,
		solarNano: sun ? BigInt(sun.lengthNano) : 0n,
		lunarNano: moon ? BigInt(moon.lengthNano) : 0n,
		phaseNano: 0n,
		deltaNano: 0n,
		yearStartRule: startRule,
	};
	if (mean) {
		if (cal["align"] === "manual") {
			spec.phaseNano = BigInt((cal["phaseNano"] as number | undefined) ?? 0);
		} else {
			const toCycle = (c: CycleField | null): Cycle | null => (c ? cycleOf(c.epochDay, c.epochNano, c.lengthNano) : null);
			const governing = toCycle(kind === SOLAR ? sun : moon);
			if (!governing) return no("is aligned to cycles, but follows no governing cycle");
			const a = alignOn(kind, governing, toCycle(sun), startRule, 0);
			if (!a) return no("is aligned to its cycles, but its epoch begins no day it can start on");
			spec.phaseNano = a.phaseNano;
			spec.deltaNano = a.deltaNano;
		}
	}
	return { ok: true, spec, clock };
}

export type CompiledResult = { ok: true; tables: CompiledCalendar; spec: CalendarSpec; clock: Clock } | { ok: false; message: string };

/** Compiles a calendar entity: the spec, then the kernel. */
export function compileEntity(cal: Entity, timeline: Entity, sky: Solution): CompiledResult {
	const spec = specFromEntity(cal, timeline, sky);
	if (!spec.ok) return spec;
	const r = compile(spec.spec);
	if (r.status !== OK || !r.compiled) return { ok: false, message: `calendar ${String(cal["name"])} ${statusMessage(r.status)}` };
	return { ok: true, tables: r.compiled, spec: spec.spec, clock: spec.clock };
}

/** The display names of a calendar, with era boundaries resolved to instants by `eraStart` and to the calendar's days by `clock`. */
export function namesFromEntity(cal: Entity, eraStart: (event: Uuid) => number | null, clock: Clock): CalendarNames {
	const months = (cal["months"] as MonthField[]).map((m) => ({
		name: m.name,
		intercalary: m.intercalary === true,
		leap: m.leap === true,
		attach: m.attach ?? "previous",
	}));
	const yn = cal["yearNumbering"] as YearNumberingField;
	let numbering: Numbering;
	if (yn.kind === "eras") {
		const eras: Era[] = [];
		for (const b of yn.boundaries) {
			const t = eraStart(b.event);
			if (t !== null) eras.push({ startDay: dayOf(clock, t), name: b.name, firstYear: b.firstYear ?? 1 });
		}
		// Stable: on a tie the later boundary stays last, and wins.
		eras.sort((a, b) => a.startDay - b.startDay);
		numbering = { kind: "eras", before: yn.before ?? null, eras };
	} else {
		numbering = yn;
	}
	return { calendarName: String(cal["name"]), months, weekdays: [...(cal["weekdays"] as string[])], numbering };
}

/** An event's exact start instant, or null. */
export function exactStart(store: Store, event: Uuid): number | null {
	const e = store.get(event);
	if (e?.type !== "event") return null;
	const start = e["start"] as { state: string; t?: number } | undefined;
	return start?.state === "exact" && typeof start.t === "number" ? start.t : null;
}

export interface CalendarEntry {
	id: Uuid;
	view: CalendarView;
	spec: CalendarSpec;
	/** Changes whenever the tables or the names do. */
	key: string;
}

let serial = 0;

/**
 * The calendar's compiled view. Tables are kept while the calendar and timeline entities are
 * the same objects (transactions replace an entity to change it) and the cycles it follows are
 * the same; names are rebuilt per revision.
 */
export function calendarEntry(store: Store, id: Uuid): CalendarEntry | null {
	const cal = store.get(id);
	const timeline = timelineOf(store);
	if (cal?.type !== "calendar" || !timeline) return null;
	const tablesKey = `calendar.tables:${id}`;
	const sky = astronomy(store);
	const cycles = JSON.stringify(calendarCycles(cal, sky));
	let tables = store.cache.get(tablesKey)?.value as { cal: Entity; timeline: Entity; cycles: string; result: CompiledResult; serial: number } | undefined;
	if (!tables || tables.cal !== cal || tables.timeline !== timeline || tables.cycles !== cycles) {
		tables = { cal, timeline, cycles, result: compileEntity(cal, timeline, sky), serial: ++serial };
		store.cache.set(tablesKey, { revision: store.revision, value: tables });
	}
	if (!tables.result.ok) return null;
	const entryKey = `calendar.entry:${id}`;
	const cached = store.cache.get(entryKey);
	if (cached && cached.revision === store.revision) {
		const e = cached.value as CalendarEntry;
		if (e.view.tables === tables.result.tables) return e;
	}
	const names = namesFromEntity(cal, (ev) => exactStart(store, ev), tables.result.clock);
	const entry: CalendarEntry = {
		id,
		view: { tables: tables.result.tables, names, clock: tables.result.clock },
		spec: tables.result.spec,
		key: `${tables.serial}:${hash(JSON.stringify(names))}`,
	};
	store.cache.set(entryKey, { revision: store.revision, value: entry });
	return entry;
}

export function timelineOf(store: Store): Entity | undefined {
	const project = store.get(store.roots.project);
	return project ? store.get(project["timeline"] as Uuid) : undefined;
}

/** The timeline's calendars, in order. */
export function calendarIds(store: Store): Uuid[] {
	return ((timelineOf(store)?.["calendars"] as Uuid[] | undefined) ?? []).filter((id) => store.get(id)?.type === "calendar");
}

function hash(s: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
	return (h >>> 0).toString(36);
}
