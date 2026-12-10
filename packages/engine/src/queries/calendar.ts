// calendar.ticks, calendar.compiled and calendar.preview: docs/design/engine-boundary.md#catalog.
import type { CalendarPreview, CalendarTicks, CompiledCalendarData, Granularity, Uuid } from "@lorebat/protocol";
import { instantTicks, rangeDays, startOf } from "../kernels/calendar/index.js";
import { astronomy } from "../model/bodies.js";
import { calendarEntry, compileEntity, exactStart, namesFromEntity, timelineOf } from "../model/calendars.js";
import { validateEntity } from "../io/schema.js";
import type { Entity } from "../io/load.js";
import { CURRENT_VERSION } from "../io/version.js";
import type { Store } from "../model/store.js";
import { ArgsError } from "../wiki/commands.js";

function entry(store: Store, id: unknown) {
	if (typeof id !== "string") throw new ArgsError("calendar must be a calendar uuid");
	const e = calendarEntry(store, id);
	if (!e) throw new ArgsError(`${id} is not a calendar`);
	return e;
}

const STEPS: Record<Granularity["unit"], (n: number) => boolean> = {
	day: (n) => [1, 2, 5, 10].includes(n),
	week: (n) => n === 1,
	month: (n) => [1, 2, 3, 6].includes(n),
	year: (n) => Number.isInteger(n) && n >= 1,
};

export function calendarTicks(store: Store, args: { calendar?: unknown; from?: unknown; to?: unknown; granularity?: unknown }): CalendarTicks {
	const e = entry(store, args.calendar);
	const { from, to } = args;
	if (typeof from !== "number" || typeof to !== "number" || !Number.isFinite(from) || !Number.isFinite(to) || from > to) {
		throw new ArgsError("from and to must be instants, from <= to");
	}
	const g = args.granularity as Granularity | undefined;
	if (!g || typeof g !== "object" || !(g.unit in STEPS) || !STEPS[g.unit](g.step)) throw new ArgsError(`invalid granularity ${JSON.stringify(g)}`);
	const list = instantTicks(e.view, Math.floor(from), Math.ceil(to), g);
	if (!list) throw new ArgsError("too many ticks: choose a coarser granularity");
	const [first, last] = rangeDays(e.view.tables);
	const firstT = startOf(e.view.clock, first);
	const afterT = startOf(e.view.clock, last + 1);
	return {
		ticks: list,
		before: from < firstT ? firstT - 1 : null,
		after: to >= afterT ? afterT : null,
		calendarName: e.view.names.calendarName,
	};
}

export function calendarCompiled(store: Store, args: { calendar?: unknown }): CompiledCalendarData {
	const e = entry(store, args.calendar);
	return { calendar: e.id as Uuid, key: e.key, view: e.view };
}

const NIL = "00000000-0000-4000-8000-000000000000";

/** Compiles a draft calendar without storing it: what the calendar editor previews and checks. */
export function calendarPreview(store: Store, args: { draft?: unknown; calendar?: unknown }): CalendarPreview {
	const draft = args.draft;
	if (typeof draft !== "object" || draft === null || Array.isArray(draft)) throw new ArgsError("draft must be a calendar");
	const timeline = timelineOf(store);
	if (!timeline) throw new ArgsError("the project has no timeline");
	const uuid = typeof args.calendar === "string" ? args.calendar : NIL;
	const fields = { ...(draft as Record<string, unknown>) };
	for (const k of ["uuid", "type", "version"]) delete fields[k];
	const entity: Entity = { uuid, type: "calendar", version: { ...CURRENT_VERSION }, ...fields };
	const valid = validateEntity(entity);
	if (!valid.ok) return { ok: false, problems: [`This calendar ${valid.message}.`] };
	if (entity["intercalation"] === "mean") return { ok: false, problems: ["Calendars with mean intercalation can't be edited here yet."] };
	const compiled = compileEntity(entity, timeline, astronomy(store));
	if (!compiled.ok) return { ok: false, problems: [`This ${compiled.message}.`] };
	return { ok: true, view: { tables: compiled.tables, names: namesFromEntity(entity, (ev) => exactStart(store, ev), compiled.clock), clock: compiled.clock } };
}
