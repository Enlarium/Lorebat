// The fatal timeline and calendar problems: docs/format/specification.md#validity
// ("The timeline or its calendars can't be computed").
import type { FatalProblem, Uuid } from "@lorebat/protocol";
import { bodyRecords, solveSky } from "../model/bodies.js";
import { compileEntity } from "../model/calendars.js";
import type { LoadedEntity } from "./load.js";

export function checkTimeline(entities: Map<string, LoadedEntity>, timeline: LoadedEntity, fail: (code: FatalProblem["code"], path: string, message: string) => void): void {
	const t = timeline.entity;
	const span = t["span"] as { minDay: number; maxDay: number };
	if (span.minDay > span.maxDay) fail("calendar", timeline.path, `has span minDay ${span.minDay} after maxDay ${span.maxDay}`);
	const home = (t["home"] as Uuid | undefined) ?? null;
	if (home !== null && entities.get(home)?.entity.type !== "body") fail("calendar", timeline.path, `names home world ${home}, which is not a body of the project`);
	// The calendars' years and months come from the bodies they name.
	const sky = solveSky(bodyRecords([...entities.values()].map((l) => l.entity)), home);
	const listed = new Set(t["calendars"] as Uuid[]);
	for (const id of listed) {
		if (entities.get(id)?.entity.type !== "calendar") fail("calendar", timeline.path, `lists calendar ${id}, which is not a calendar of the project`);
	}
	for (const l of entities.values()) {
		if (l.entity.type !== "calendar") continue;
		if (!listed.has(l.entity.uuid)) {
			fail("calendar", l.path, "is not listed in the timeline's calendars");
			continue;
		}
		if (span.minDay > span.maxDay) continue;
		const r = compileEntity(l.entity, t, sky);
		if (!r.ok) fail("calendar", l.path, `can't be computed: ${r.message}`);
	}
}
