// A calendar's day and astronomical cycles, from the bodies it names:
// docs/format/calendars.md#astronomical-characteristics.
//
// A calendar names `body`, a body orbiting a star, whose orbital period is its year, and
// `satellite`, a body orbiting that body, whose synodic period is its month. Its day is the mean
// solar day of the world it is kept on: `body`, or for a lunar calendar without one, the
// satellite's parent. Instants are SI seconds; the calendar counts local days from its `epoch`
// instant (kernels/time/clock.ts). Year and month lengths and reference instants are rounded here
// to billionths of a local day, so calendar arithmetic stays exact: the kernel only ever sees
// integers.
import type { Uuid } from "@lorebat/protocol";
import { decimalValue, meanConjunction, meanLongitudeZero, valueOf, type SolvedBody, type Solution } from "../kernels/orbits/index.js";
import { dayNsOf, type Clock } from "../kernels/time/index.js";
import type { Entity } from "../io/load.js";

const NANO = 1e9;

/** A cycle as the calendar kernel's `cycleOf` takes it: length and reference instant, in billionths of a local day. */
export interface CycleField {
	lengthNano: number;
	epochDay: number;
	epochNano: number;
}

/** A cycle in physical time: its length and one of its instants, SI seconds. */
export interface PhysicalCycle {
	period: number;
	reference: number;
}

export type CyclesResult = { ok: true; clock: Clock; sun: CycleField | null; moon: CycleField | null } | { ok: false; message: string };

/** A body's mean longitude Ω + ω + M at its epoch, degrees. */
function meanLongitude(b: SolvedBody): number {
	const o = b.record.orbit;
	const deg = (d: { m: number; e: number } | undefined) => (d ? decimalValue(d) : 0);
	return deg(o?.ascendingNode) + deg(o?.periapsisArgument) + deg(o?.meanAnomaly);
}

/** The year of `id`, a body orbiting a star: its orbital period and when its mean longitude is 0. */
export function yearOf(sky: Solution, id: Uuid): PhysicalCycle | string {
	const b = sky.bodies.get(id);
	if (!b) return `names body ${id}, which is not a body of the project`;
	const name = b.record.name;
	const parent = b.record.parent === null ? undefined : sky.bodies.get(b.record.parent);
	if (!parent || b.derived.light !== parent.record.uuid) return `follows ${name}, which doesn't orbit a star`;
	const period = valueOf(b.derived, "period");
	if (period === null || !(period > 0)) return `follows ${name}, whose year can't be computed`;
	return { period, reference: b.epoch + meanLongitudeZero(meanLongitude(b), period) };
}

/** The month of `id`, a body orbiting a body that orbits a star; `body`, if given, must be its parent. Its synodic period and a mean new moon. */
export function monthOf(sky: Solution, id: Uuid, body: Uuid | null): PhysicalCycle | string {
	const s = sky.bodies.get(id);
	if (!s) return `names satellite ${id}, which is not a body of the project`;
	const name = s.record.name;
	const parent = s.record.parent === null ? undefined : sky.bodies.get(s.record.parent);
	if (body !== null && s.record.parent !== body) return `takes its month from ${name}, which doesn't orbit ${sky.bodies.get(body)?.record.name ?? "its body"}`;
	const star = parent?.record.parent == null ? undefined : sky.bodies.get(parent.record.parent);
	if (!parent || !star || parent.derived.light !== star.record.uuid) return `takes its month from ${name}, which doesn't orbit a body that orbits a star`;
	const synodicPeriod = valueOf(s.derived, "synodicPeriod"), satPeriod = valueOf(s.derived, "period"), parentPeriod = valueOf(parent.derived, "period");
	if (synodicPeriod === null || satPeriod === null || parentPeriod === null || !(synodicPeriod > 0)) return `takes its month from ${name}, whose month can't be computed`;
	// Both mean longitudes at the satellite's epoch.
	const parentLongitude = meanLongitude(parent) + 360 * (((s.epoch - parent.epoch) / parentPeriod) % 1);
	const offset = meanConjunction(meanLongitude(s), satPeriod, parentLongitude, parentPeriod);
	if (offset === null) return `takes its month from ${name}, whose month can't be computed`;
	return { period: synodicPeriod, reference: s.epoch + offset };
}

/** The world whose solar day a calendar counts: its body, else its satellite's parent. */
export function dayBodyOf(cal: Entity, sky: Solution): Uuid | null {
	const body = (cal["body"] as Uuid | undefined) ?? null;
	if (body !== null) return body;
	const satellite = (cal["satellite"] as Uuid | undefined) ?? null;
	return satellite === null ? null : (sky.bodies.get(satellite)?.record.parent ?? null);
}

/** The mean solar day of a body, s, or why it has none a calendar can count. */
export function solarDayOf(sky: Solution, id: Uuid): number | string {
	const b = sky.bodies.get(id);
	if (!b) return `counts the days of ${id}, which is not a body of the project`;
	const day = valueOf(b.derived, "solarDay");
	if (day === null || !(day > 0)) return `counts the days of ${b.record.name}, whose solar day can't be computed (a locked world has no day of its own)`;
	if (dayNsOf(day) === null) return `counts the days of ${b.record.name}, whose solar day is shorter than a second or too long to count`;
	return day;
}

/** A calendar's clock: its epoch and the solar day of the world it is kept on. */
export function clockOf(cal: Entity, sky: Solution): Clock | string {
	const body = dayBodyOf(cal, sky);
	if (body === null) return "names neither a body nor a satellite";
	const day = solarDayOf(sky, body);
	if (typeof day === "string") return day;
	return { epoch: cal["epoch"] as number, dayNs: dayNsOf(day)! };
}

/** A physical cycle in the clock's local days, or why a calendar can't follow it. */
export function cycleIn(clock: Clock, c: PhysicalCycle, what: string): CycleField | string {
	const day = clock.dayNs / NANO;
	const lengthDays = c.period / day;
	const lengthNano = Math.round(lengthDays * NANO);
	if (!(lengthNano > NANO)) return `${what} lasts ${lengthDays.toPrecision(6)} days; a calendar needs one longer than a day`;
	if (!Number.isSafeInteger(lengthNano)) return `${what} is too long for a calendar`;
	const offsetNano = Math.round(((c.reference - clock.epoch) / day) * NANO);
	if (!Number.isSafeInteger(offsetNano)) return `${what} can't be placed against the calendar's epoch`;
	const epochDay = Math.floor(offsetNano / NANO);
	return { lengthNano, epochDay, epochNano: offsetNano - epochDay * NANO };
}

/** A calendar's clock and the cycles it follows: its year for solar and lunisolar calendars, its month for lunar and lunisolar ones. */
export function calendarCycles(cal: Entity, sky: Solution): CyclesResult {
	const body = (cal["body"] as Uuid | undefined) ?? null;
	const satellite = (cal["satellite"] as Uuid | undefined) ?? null;
	if (body === null && satellite === null) return { ok: false, message: "names neither a body nor a satellite" };
	const year = body === null ? null : yearOf(sky, body);
	if (typeof year === "string") return { ok: false, message: year };
	const month = satellite === null ? null : monthOf(sky, satellite, body);
	if (typeof month === "string") return { ok: false, message: month };
	const clock = clockOf(cal, sky);
	if (typeof clock === "string") return { ok: false, message: clock };
	const name = (id: Uuid) => sky.bodies.get(id)?.record.name ?? id;
	const sun = year === null ? null : cycleIn(clock, year, "its year");
	if (typeof sun === "string") return { ok: false, message: `can't follow ${name(body!)}: ${sun}` };
	const moon = month === null ? null : cycleIn(clock, month, "its month");
	if (typeof moon === "string") return { ok: false, message: `can't take its month from ${name(satellite!)}: ${moon}` };
	return { ok: true, clock, sun: cal["kind"] === "lunar" ? null : sun, moon };
}
