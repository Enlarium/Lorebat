// A new, empty project: the five root entities, one calendar, the wiki's home article
// (docs/design/wiki.md#page-anatomy: "A new project creates it as a generic article titled Home")
// and the Solar System, whose Earth is the home world the Gregorian calendar follows.
import type { Entity } from "./load.js";
import { CURRENT_VERSION } from "./version.js";

export function newProjectEntities(name: string, newUuid: () => string): Entity[] {
	const v = () => ({ ...CURRENT_VERSION });
	const [project, timeline, wiki, settings, view, calendar, system, sun, earth, moon, home] = Array.from({ length: 11 }, newUuid) as string[] & { length: 11 };
	const months = [
		["January", 31],
		["February", 28],
		["March", 31],
		["April", 30],
		["May", 31],
		["June", 30],
		["July", 31],
		["August", 31],
		["September", 30],
		["October", 31],
		["November", 30],
		["December", 31],
	].map(([n, length]) => ({ id: newUuid(), name: n as string, length: length as number }));
	const february = months[1]!.id;
	return [
		{ uuid: project!, type: "project", version: v(), format: "lorebat", name, description: "", timeline, wiki, settings, view },
		{
			uuid: timeline!,
			type: "timeline",
			version: v(),
			calendars: [calendar],
			span: { minDay: -719162, maxDay: 2932896 },
			home: earth,
		},
		...solarSystem(v, system!, sun!, earth!, moon!),
		{ uuid: wiki!, type: "wiki", version: v(), home },
		{ uuid: settings!, type: "settings", version: v(), defaultDeathState: "future", chainLimit: 32, snap: true, locked: true },
		{ uuid: view!, type: "view", version: v(), cursors: { current: 0, inspection: null }, globalFilter: null, strands: [{ filter: null }] },
		{
			uuid: calendar!,
			type: "calendar",
			version: v(),
			name: "Gregorian",
			kind: "solar",
			intercalation: "rules",
			body: earth,
			epochDay: 0,
			epochYear: 1970,
			epochWeekday: 3,
			yearNumbering: { kind: "era", before: "BC", after: "AD" },
			range: { minYear: 1, maxYear: 9999 },
			months,
			weekdays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
			leapRules: [
				{ every: 4, offset: 0, month: february, days: 1 },
				{ every: 100, offset: 0, month: february, days: -1 },
				{ every: 400, offset: 0, month: february, days: 1 },
			],
		},
		{ uuid: home!, type: "article", version: v(), title: "Home" },
	];
}

/**
 * The Sun, Earth and Moon, with the mean tropical year, 365.2422 days, its March equinox at day
 * 11036.316 (2000-03-20 07:35), and the mean synodic month, 29.530589 days, a new moon at day
 * 10962.7597 (2000-01-06 18:14). The orbits are chosen so the calendar cycles come out exactly
 * at those values (docs/format/calendars.md#astronomical-characteristics).
 */
function solarSystem(v: () => Entity["version"], system: string, sun: string, earth: string, moon: string): Entity[] {
	const body = (uuid: string, fields: Record<string, unknown>): Entity => ({ uuid, type: "body", version: v(), ...fields });
	return [
		body(system, { name: "Solar System", kind: "system", parent: null }),
		body(sun, { name: "Sun", kind: "star", parent: system, mass: { m: 1, e: 0, unit: "solarMass" } }),
		body(earth, {
			name: "Earth",
			kind: "planet",
			parent: sun,
			mass: { m: 1, e: 0, unit: "earthMass" },
			radius: { m: 1, e: 0, unit: "earthRadius" },
			orbit: { period: { m: 3652422, e: -4, unit: "earthDay" }, meanAnomaly: { m: -3114645569433105, e: -16 }, epochDay: 11036 },
			spin: { solarDay: { m: 24, e: 0, unit: "h" }, axialTilt: { m: 2344, e: -2 } },
		}),
		body(moon, {
			name: "Moon",
			kind: "moon",
			parent: earth,
			mass: { m: 123, e: -4, unit: "earthMass" },
			radius: { m: 17374, e: -1, unit: "km" },
			orbit: { period: { m: 2732158242460779, e: -14, unit: "earthDay" }, meanAnomaly: { m: 974893208092349, e: -13 }, epochDay: 10962 },
		}),
	];
}
