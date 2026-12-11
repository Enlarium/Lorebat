// A new, empty project: the five root entities, one calendar, the wiki's home article
// (docs/wiki/pages.md#page-anatomy: "A new project creates it as a generic article titled Home")
// and the Solar System, whose Earth the Gregorian calendar follows. t = 0 is 1970-01-01 00:00, so
// instants read as Unix time; every view displays the Gregorian calendar to begin with.
import type { Entity } from "./load.js";
import { CURRENT_VERSION } from "./version.js";
import { template } from "../kernels/orbits/templates.js";

const DAY = 86_400;

export function newProjectEntities(name: string, newUuid: () => string): Entity[] {
	const v = () => ({ ...CURRENT_VERSION });
	const [project, timeline, wiki, settings, view, calendar, sun, earth, moon, home] = Array.from({ length: 10 }, newUuid) as string[] & { length: 10 };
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
			// 0001-01-01 00:00:00 to 9999-12-31 23:59:59 in the Gregorian calendar.
			span: { min: -719162 * DAY, max: 2932897 * DAY - 1 },
		},
		...solarSystem(v, sun!, earth!, moon!),
		{ uuid: wiki!, type: "wiki", version: v(), home },
		{ uuid: settings!, type: "settings", version: v(), defaultDeathState: "future", chainLimit: 32, snap: true, locked: true },
		{ uuid: view!, type: "view", version: v(), cursors: { current: 0, inspection: null }, display: { timeline: calendar, astronomy: calendar, wiki: calendar }, globalFilter: null, strands: [{ filter: null }] },
		{
			uuid: calendar!,
			type: "calendar",
			version: v(),
			name: "Gregorian",
			kind: "solar",
			intercalation: "rules",
			body: earth,
			epoch: 0,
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
 * The Sun, Earth and Moon from their templates, with the mean tropical year, 365.2422 days, its
 * March equinox 11036.316 days after t = 0 (2000-03-20 07:35), and the mean synodic month,
 * 29.530589 days, a new moon 10962.7597 days after t = 0 (2000-01-06 18:14). Earth's solar day is
 * exactly 24 h, the Gregorian calendar's day. The orbits are chosen so the calendar cycles come
 * out exactly at those values (docs/format/calendars/astronomical.md). The Sun is
 * the central body and holds the system's age.
 */
function solarSystem(v: () => Entity["version"], sun: string, earth: string, moon: string): Entity[] {
	const body = (uuid: string, fields: Record<string, unknown>): Entity => ({ uuid, type: "body", version: v(), ...fields });
	const earthFields = template("earth");
	const moonFields = template("moon");
	// The central body's equator is the reference plane, so it has no tilt.
	const sunFields = template("sun");
	const sunSpin = { ...sunFields.spin };
	delete sunSpin.axialTilt;
	return [
		body(sun, { name: "Sun", parent: null, ...sunFields, spin: sunSpin, age: { m: 46, e: -1, unit: "gigayear" } }),
		body(earth, {
			name: "Earth",
			parent: sun,
			...earthFields,
			orbit: { period: { m: 3652422, e: -4, unit: "earthDay" }, eccentricity: earthFields.orbit!.eccentricity, meanAnomaly: { m: -3114645569433105, e: -16 }, epoch: 11036 * DAY },
		}),
		body(moon, {
			name: "Moon",
			parent: earth,
			...moonFields,
			orbit: { period: { m: 2732158242460779, e: -14, unit: "earthDay" }, eccentricity: moonFields.orbit!.eccentricity, inclination: moonFields.orbit!.inclination, meanAnomaly: { m: 974893208092349, e: -13 }, epoch: 10962 * DAY },
		}),
	];
}
