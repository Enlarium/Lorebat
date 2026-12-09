// A calendar's astronomical cycles, from the bodies it names: docs/format/calendars.md#astronomical-characteristics.
//
// A calendar names `body`, a body orbiting a star, whose orbital period is its year, and
// `satellite`, a body orbiting that body, whose synodic period is its month. Their lengths and
// reference instants are rounded here to billionths of a day, so calendar arithmetic stays exact:
// the kernel only ever sees integers.
import type { Uuid } from "@lorebat/protocol";
import { decimalValue, meanConjunction, meanLongitudeZero, type SolvedBody, type Solution } from "../kernels/orbits/index.js";
import type { Entity } from "../io/load.js";

const NANO = 1e9;

/** A cycle as the calendar kernel's `cycleOf` takes it: length and reference instant, in billionths of a day. */
export interface CycleField {
	lengthNano: number;
	epochDay: number;
	epochNano: number;
}

export type CyclesResult = { ok: true; sun: CycleField | null; moon: CycleField | null } | { ok: false; message: string };

/** A body's mean longitude Ω + ω + M at its epoch day, degrees. */
function meanLongitude(b: SolvedBody): number {
	const o = b.record.orbit;
	const deg = (d: { m: number; e: number } | undefined) => (d ? decimalValue(d) : 0);
	return deg(o?.ascendingNode) + deg(o?.periapsisArgument) + deg(o?.meanAnomaly);
}

/** A cycle from a length and an instant `offsetDays` after `day`, or why it can't be one. */
function cycle(what: string, lengthDays: number, day: number, offsetDays: number): CycleField | string {
	const lengthNano = Math.round(lengthDays * NANO);
	if (!(lengthNano > NANO)) return `${what} lasts ${lengthDays.toPrecision(6)} days; a calendar needs one longer than a day`;
	if (!Number.isSafeInteger(lengthNano)) return `${what} is too long for a calendar`;
	const offsetNano = Math.round(offsetDays * NANO);
	const epochDay = day + Math.floor(offsetNano / NANO);
	return { lengthNano, epochDay, epochNano: offsetNano - Math.floor(offsetNano / NANO) * NANO };
}

/** The year of `id`, a body orbiting a star. */
export function yearOf(sky: Solution, id: Uuid): CycleField | string {
	const b = sky.bodies.get(id);
	if (!b) return `names body ${id}, which is not a body of the project`;
	const name = b.record.name;
	const parent = b.record.parent === null ? undefined : sky.bodies.get(b.record.parent);
	if (parent?.record.kind !== "star") return `follows ${name}, which doesn't orbit a star`;
	if (b.derived.period === null) return `follows ${name}, whose year can't be computed`;
	const periodDays = b.derived.period / (sky.dayLengthMs / 1000);
	const r = cycle("its year", periodDays, b.epochDay, meanLongitudeZero(meanLongitude(b), periodDays));
	return typeof r === "string" ? `can't follow ${name}: ${r}` : r;
}

/** The month of `id`, a body orbiting a body that orbits a star; `body`, if given, must be its parent. */
export function monthOf(sky: Solution, id: Uuid, body: Uuid | null): CycleField | string {
	const s = sky.bodies.get(id);
	if (!s) return `names satellite ${id}, which is not a body of the project`;
	const name = s.record.name;
	const parent = s.record.parent === null ? undefined : sky.bodies.get(s.record.parent);
	if (body !== null && s.record.parent !== body) return `takes its month from ${name}, which doesn't orbit ${sky.bodies.get(body)?.record.name ?? "its body"}`;
	const star = parent?.record.parent == null ? undefined : sky.bodies.get(parent.record.parent);
	if (!parent || star?.record.kind !== "star") return `takes its month from ${name}, which doesn't orbit a body that orbits a star`;
	const daySeconds = sky.dayLengthMs / 1000;
	if (s.derived.synodicPeriod === null || s.derived.period === null || parent.derived.period === null) return `takes its month from ${name}, whose month can't be computed`;
	const satDays = s.derived.period / daySeconds;
	const parentDays = parent.derived.period / daySeconds;
	// Both mean longitudes on the satellite's epoch day.
	const parentLongitude = meanLongitude(parent) + 360 * (((s.epochDay - parent.epochDay) / parentDays) % 1);
	const offset = meanConjunction(meanLongitude(s), satDays, parentLongitude, parentDays);
	if (offset === null) return `takes its month from ${name}, whose month can't be computed`;
	const r = cycle("its month", s.derived.synodicPeriod / daySeconds, s.epochDay, offset);
	return typeof r === "string" ? `can't take its month from ${name}: ${r}` : r;
}

/** The cycles a calendar follows: its year for solar and lunisolar calendars, its month for lunar and lunisolar ones. */
export function calendarCycles(cal: Entity, sky: Solution): CyclesResult {
	const body = (cal["body"] as Uuid | undefined) ?? null;
	const satellite = (cal["satellite"] as Uuid | undefined) ?? null;
	if (body === null && satellite === null) return { ok: false, message: "names neither a body nor a satellite" };
	const year = body === null ? null : yearOf(sky, body);
	if (typeof year === "string") return { ok: false, message: year };
	const month = satellite === null ? null : monthOf(sky, satellite, body);
	if (typeof month === "string") return { ok: false, message: month };
	return { ok: true, sun: cal["kind"] === "lunar" ? null : year, moon: month };
}
