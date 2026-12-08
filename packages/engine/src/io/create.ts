// A new, empty project: the five root entities, one calendar and the wiki's home article
// (docs/design/wiki.md#page-anatomy: "A new project creates it as a generic article titled Home").
import type { Entity } from "./load.js";
import { CURRENT_VERSION } from "./version.js";

export function newProjectEntities(name: string, newUuid: () => string): Entity[] {
	const v = () => ({ ...CURRENT_VERSION });
	const [project, timeline, wiki, settings, view, calendar, sun, moon, home] = Array.from({ length: 9 }, newUuid) as string[] & { length: 9 };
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
			cycles: [
				{ id: sun, name: "Sun", kind: "solar", lengthNano: 365242200000, epochDay: 11036, epochNano: 316000000 },
				{ id: moon, name: "Moon", kind: "lunar", lengthNano: 29530589000, epochDay: 10962, epochNano: 759700000 },
			],
		},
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
			solarCycle: sun,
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
