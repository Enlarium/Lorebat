// Loads the calendar golden vectors (test/golden/calendar/*.json) as entities: names become
// uuids, and each calendar, the timeline and its bodies are checked against their schemas.
//
// Every golden calendar is kept on the golden Earth, whose day is exactly 86 400 s, so the
// vectors give days as standard days from t = 0 (instant = day × 86 400): the suite maps them to
// and from each calendar's local days through its clock.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Entity } from "../../src/io/load.js";
import { validateEntity } from "../../src/io/schema.js";
import type { Solution } from "../../src/kernels/orbits/index.js";
import { bodyRecords, solveSky } from "../../src/model/bodies.js";
import { CURRENT_VERSION } from "../../src/io/version.js";
import { uuid } from "../helpers.js";

export const GOLDEN = fileURLToPath(new URL("./calendar/", import.meta.url));

export type Vector =
	| { op: "date"; day: number; date: [number, string, number]; weekday?: string }
	| { op: "invalidDate"; date: [number, string, number] }
	| { op: "yearStart"; year: number; day: number }
	| { op: "yearLength"; year: number; days: number }
	| { op: "monthLengths"; year: number; lengths: number[] }
	| { op: "yearsWithLength"; from: number; to: number; length: number; years: number[] }
	| { op: "countYearsWithLength"; from: number; to: number; length: number; count: number }
	| { op: "yearsWithMonths"; from: number; to: number; months: number; years: number[] }
	| { op: "display"; day: number; text: string }
	| { op: "snap"; asked: number; epochDay: number; phaseNano: number; deltaNano: number }
	| { op: "input"; era: string | null; date: [number, string, number]; day?: number; error?: string; suggestion?: number }
	| { op: "pending"; what: string };

export interface GoldenCalendar {
	file: string;
	calendar: Entity;
	timeline: Entity;
	/** The bodies of the timeline, solved: what the calendar's cycles come from. */
	sky: Solution;
	/** Era boundary events by uuid, with their exact start days (standard days from t = 0). */
	events: Map<string, number>;
	monthIndex: (name: string) => number;
	vectors: Vector[];
}

const read = (name: string) => JSON.parse(readFileSync(GOLDEN + name, "utf8")) as Record<string, unknown>;

function check(e: Entity, file: string): Entity {
	const v = validateEntity(e);
	if (!v.ok) throw new Error(`golden ${file}: ${e.type} ${v.message}`);
	return e;
}

/** The golden timeline and its bodies: names become uuids, parents resolved by name. */
export function goldenTimeline(): { timeline: Entity; bodies: Entity[]; bodyIds: Map<string, string>; sky: Solution } {
	const t = read("timeline.json");
	const raw = t["bodies"] as Record<string, unknown>[];
	const bodyIds = new Map(raw.map((b, i) => [b["name"] as string, uuid(900 + i)]));
	const byName = (name: unknown) => {
		const u = bodyIds.get(name as string);
		if (!u) throw new Error(`golden timeline.json: unknown body ${String(name)}`);
		return u;
	};
	const bodies = raw.map((b) => check({ uuid: byName(b["name"]), type: "body", version: { ...CURRENT_VERSION }, ...b, parent: b["parent"] === null ? null : byName(b["parent"]) } as Entity, "timeline.json"));
	const timeline = { uuid: uuid(899), type: "timeline", version: { ...CURRENT_VERSION }, calendars: [uuid(1)], span: t["span"] } as Entity;
	const sky = solveSky(bodyRecords(bodies));
	return { timeline: check(timeline, "timeline.json"), bodies, bodyIds, sky };
}

export function loadGolden(file: string): GoldenCalendar {
	const raw = read(file);
	const { timeline, bodyIds, sky } = goldenTimeline();
	const c = structuredClone(raw["calendar"]) as Record<string, unknown>;
	const months = c["months"] as Record<string, unknown>[];
	const monthIds = new Map<string, string>();
	months.forEach((m, i) => {
		monthIds.set(m["name"] as string, uuid(1000 + i));
		m["id"] = uuid(1000 + i);
	});
	const id = (map: Map<string, string>, name: unknown) => {
		const u = map.get(name as string);
		if (!u) throw new Error(`golden ${file}: unknown name ${String(name)}`);
		return u;
	};
	for (const r of c["leapRules"] as Record<string, unknown>[]) r["month"] = id(monthIds, r["month"]);
	if (c["leapMonth"] !== undefined) c["leapMonth"] = id(monthIds, c["leapMonth"]);
	for (const f of ["body", "satellite"]) if (c[f] !== undefined) c[f] = id(bodyIds, c[f]);
	const events = new Map<string, number>();
	const eventIds = new Map<string, string>();
	Object.entries((raw["events"] as Record<string, number> | undefined) ?? {}).forEach(([name, day], i) => {
		eventIds.set(name, uuid(2000 + i));
		events.set(uuid(2000 + i), day);
	});
	const yn = c["yearNumbering"] as { kind: string; boundaries?: Record<string, unknown>[] };
	for (const b of yn.boundaries ?? []) b["event"] = id(eventIds, b["event"]);
	const calendar = check({ uuid: uuid(1), type: "calendar", version: { ...CURRENT_VERSION }, ...c } as Entity, file);
	const names = months.map((m) => m["name"] as string);
	return {
		file,
		calendar,
		timeline,
		sky,
		events,
		monthIndex: (name) => {
			const i = names.indexOf(name);
			if (i < 0) throw new Error(`golden ${file}: unknown month ${name}`);
			return i;
		},
		vectors: raw["vectors"] as Vector[],
	};
}

export function goldenFiles(): string[] {
	return readdirSync(GOLDEN)
		.filter((f) => f.endsWith(".json") && f !== "timeline.json")
		.sort();
}
