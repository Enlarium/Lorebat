// Live values in article bodies, `[[<uuid>#<field>]]`: docs/wiki/live-values.md.
//
// Each is worked out from the project as it stands whenever a page is built, and never stored.
// To the user a value is a dotted path, such as astronomy.Sun.mass.
import type { Uuid, ValueEntity, ValueNamespace, ValueTarget } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import type { Store } from "../model/store.js";
import { astronomy } from "../model/bodies.js";
import { calendarEntry } from "../model/calendars.js";
import { displayName, nameOf, pageRef } from "../model/names.js";
import { high, low, type TimePoint } from "../model/points.js";
import { ageOn, dayAt, formatInstant, rangeDays, shownYear, weekday, yearText, dayToDate, type CalendarView } from "../kernels/calendar/index.js";
import { formatCounter, HOUR, STANDARD_DAY } from "../kernels/time/index.js";
import { AU, formatNumber, valueOf } from "../kernels/orbits/index.js";

const NAMESPACES: Partial<Record<Entity["type"], ValueNamespace>> = { body: "astronomy", calendar: "calendar", person: "people", event: "events" };
const BODY_FIELDS = ["day", "year", "yearInDays", "month", "mass", "radius", "gravity", "distance", "temperature"];
const CALENDAR_FIELDS = ["today", "todayWeekday", "todayMonth", "todayYear", "daysPerWeek", "monthsPerYear", "daysPerYear"];
const JULIAN_YEAR = 31_557_600;

/** A period in SI units: hours below two days, else standard days of 86 400 s. */
export function formatPeriod(seconds: number): string {
	return seconds < 2 * STANDARD_DAY ? `${formatNumber(seconds / HOUR, 5)} h` : `${formatNumber(seconds / STANDARD_DAY, 6)} standard days`;
}

/** The calendar the wiki shows dates in: its own, else until one is picked the timeline's. Null for the counter. */
export function wikiCalendarId(view: Entity | undefined): Uuid | null {
	const display = view?.["display"] as { timeline?: Uuid | null; wiki?: Uuid | null } | undefined;
	return (display?.wiki === undefined ? display?.timeline : display.wiki) ?? null;
}

function viewOf(store: Store): Entity | undefined {
	const project = store.get(store.roots.project);
	return project ? store.get(project["view"] as Uuid) : undefined;
}

function wikiCalendar(store: Store): CalendarView | null {
	const id = wikiCalendarId(viewOf(store));
	return id === null ? null : (calendarEntry(store, id)?.view ?? null);
}

/** The instant values "at the cursor" are taken at: the inspection cursor, else the current one. */
function cursor(store: Store): number {
	const c = viewOf(store)?.["cursors"] as { current: number; inspection: number | null } | undefined;
	return c?.inspection ?? c?.current ?? 0;
}

function bodyValue(store: Store, body: Entity, field: string): string | null {
	const sky = astronomy(store);
	const b = sky.bodies.get(body.uuid);
	if (!b) return null;
	const dv = b.derived;
	const v = (id: Parameters<typeof valueOf>[1]) => valueOf(dv, id);
	const unit = (x: number | null, digits: number, name: string, scale = 1) => (x === null ? null : `${formatNumber(x / scale, digits)} ${name}`);
	const period = (x: number | null) => (x === null ? null : formatPeriod(x));
	switch (field) {
		case "day":
			return period(v("solarDay"));
		case "year":
			return period(v("period"));
		case "yearInDays": {
			const year = v("period"), day = v("solarDay");
			return year === null || day === null || !(day > 0) ? null : formatNumber(year / day, 6);
		}
		case "month": {
			// A moon's: it circles a body that shares its light but isn't the light.
			const parent = b.record.parent === null ? undefined : sky.bodies.get(b.record.parent);
			const moon = parent && parent.derived.light !== null && dv.light === parent.derived.light && parent.record.uuid !== dv.light;
			return moon ? period(v("synodicPeriod")) : null;
		}
		case "mass":
			return unit(v("mass"), 4, "kg");
		case "radius":
			return unit(v("radius"), 5, "km", 1000);
		case "gravity":
			return unit(v("surfaceGravity"), 3, "m/s²");
		case "distance": {
			const a = v("semiMajorAxis");
			return a !== null && a < 0.01 * AU ? unit(a, 5, "km", 1000) : unit(a, 5, "au", AU);
		}
		case "temperature": {
			const surface = v("surfaceTemperature");
			return surface === null ? unit(v("temperature"), 4, "K") : `${formatNumber(surface - 273.15, 3)} °C`;
		}
		default:
			return null;
	}
}

/** `weekday.2` and `month.3` as their name and index from 0. */
function indexed(field: string): { of: string; i: number } | null {
	const m = /^(weekday|month)\.([1-9][0-9]*)$/.exec(field);
	return m ? { of: m[1]!, i: Number(m[2]) - 1 } : null;
}

function calendarValue(store: Store, cal: Entity, field: string): string | null {
	const view = calendarEntry(store, cal.uuid)?.view;
	if (!view) return null;
	const { names, tables } = view;
	const at = indexed(field);
	if (at) return (at.of === "weekday" ? names.weekdays[at.i] : names.months[at.i]?.name) ?? null;
	switch (field) {
		case "daysPerWeek":
			return String(names.weekdays.length);
		case "monthsPerYear":
			return String(names.months.filter((m) => !m.leap && !m.intercalary).length);
		case "daysPerYear": {
			const [first, last] = rangeDays(tables);
			return tables.years > 0 ? formatNumber((last - first + 1) / tables.years, 5) : null;
		}
	}
	const t = cursor(store);
	if (field === "today") return formatInstant(view, t, false).text;
	const day = dayAt(view, t);
	const date = [0, 0, 0];
	const [first, last] = rangeDays(tables);
	if (day < first || day > last) return null;
	dayToDate(tables, day, date);
	const [y, m] = date as [number, number, number];
	switch (field) {
		case "todayWeekday":
			return names.weekdays[weekday(tables, day)] ?? null;
		case "todayMonth":
			return names.months[m]?.name ?? null;
		case "todayYear":
			return yearText(shownYear(view, y, day));
		default:
			return null;
	}
}

/** The start of a person's birth or death event. */
function lifePoint(store: Store, person: Entity, key: "birth" | "death"): TimePoint | undefined {
	const id = person[key] as Uuid | undefined;
	return id === undefined ? undefined : (store.get(id)?.["start"] as TimePoint | undefined);
}

/**
 * A person's age at the cursor, or at their death if that came first. A range when the birth or
 * death is bounded. Counted in the wiki's calendar, else in Julian years.
 */
function age(store: Store, person: Entity): string | null {
	const birth = lifePoint(store, person, "birth");
	const born = { low: low(birth), high: high(birth) };
	if (!Number.isFinite(born.low) || !Number.isFinite(born.high)) return null;
	const now = cursor(store);
	if (now < born.low) return "not yet born";
	const death = lifePoint(store, person, "death");
	// The age stops at death: the earliest it can be for the low end, the latest for the high.
	const until = (end: number) => (Number.isFinite(end) ? Math.min(now, end) : now);
	const view = wikiCalendar(store);
	const years = (from: number, to: number): number => {
		if (to < from) return 0;
		return view ? ageOn(view.tables, dayAt(view, from), dayAt(view, to)) : Math.floor((to - from) / JULIAN_YEAR);
	};
	const youngest = years(born.high, until(low(death)));
	const oldest = years(born.low, until(high(death)));
	if (Number.isNaN(youngest) || Number.isNaN(oldest)) return null;
	const text = youngest === oldest ? String(youngest) : `${youngest}–${oldest}`;
	return view ? text : `${text} yr`;
}

function pointText(view: CalendarView | null, p: TimePoint | undefined): string | null {
	switch (p?.state) {
		case "exact":
			return view ? formatInstant(view, p.t, false).text : formatCounter(p.t);
		case "indeterminate":
			return p.dir === "past" ? "long ago" : "far future";
		case "bounded": {
			const a = pointText(view, p.start), b = pointText(view, p.end);
			return a === null || b === null ? null : `between ${a} and ${b}`;
		}
		default:
			return null;
	}
}

/** The value as shown, or null when the entity, the field or the value isn't there. */
export function resolveValue(store: Store, uuid: Uuid, field: string): string | null {
	const e = store.get(uuid);
	switch (e?.type) {
		case "body":
			return bodyValue(store, e, field);
		case "calendar":
			return calendarValue(store, e, field);
		case "person":
			return field === "age" ? age(store, e) : null;
		case "event":
			return field === "start" ? pointText(wikiCalendar(store), e["start"] as TimePoint) : null;
		default:
			return null;
	}
}

function nameFor(store: Store, e: Entity): string {
	return e.type === "calendar" ? nameOf(store, e.uuid) : displayName(store, e);
}

/** A reference, `<uuid>#<field>`, with its path as it reads now and its value. */
export function valueTarget(store: Store, ref: string): ValueTarget {
	const [uuid, field = ""] = ref.split("#") as [Uuid, string?];
	const e = store.get(uuid);
	const namespace = e && NAMESPACES[e.type];
	if (!e || !namespace) return { path: null, text: null, page: null };
	return { path: `${namespace}.${nameFor(store, e)}.${field}`, text: resolveValue(store, uuid, field), page: pageRef(store, e)?.id ?? null };
}

function fieldsOf(store: Store, e: Entity): string[] {
	switch (e.type) {
		case "body":
			return BODY_FIELDS;
		case "calendar": {
			const names = calendarEntry(store, e.uuid)?.view.names;
			if (!names) return [];
			return [...CALENDAR_FIELDS, ...names.weekdays.map((_, i) => `weekday.${i + 1}`), ...names.months.map((_, i) => `month.${i + 1}`)];
		}
		case "person":
			return ["age"];
		case "event":
			return ["start"];
		default:
			return [];
	}
}

/** Everything an article can take a value from, with each field's value now, for autocomplete. */
export function valueCatalog(store: Store): ValueEntity[] {
	const out: ValueEntity[] = [];
	for (const e of store.entities.values()) {
		const namespace = NAMESPACES[e.type];
		if (!namespace) continue;
		const fields = fieldsOf(store, e).map((field) => ({ field, text: resolveValue(store, e.uuid, field) }));
		// A body offers only what it has; the rest may gain a value as the cursor moves.
		const offered = e.type === "body" ? fields.filter((f) => f.text !== null) : fields;
		if (offered.length === 0) continue;
		const parent = e.type === "body" ? (e["parent"] as Uuid | null) : null;
		const detail = e.type === "body" ? (parent ? `orbits ${nameOf(store, parent)}` : "central body") : e.type;
		out.push({ uuid: e.uuid, namespace, name: nameFor(store, e), detail, fields: offered });
	}
	return out.sort((a, b) => a.namespace.localeCompare(b.namespace) || a.name.localeCompare(b.name));
}
