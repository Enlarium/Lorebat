// The fatal timeline and calendar problems: docs/format/specification.md#validity
// ("The timeline or its calendars can't be computed").
import type { FatalProblem, Uuid } from "@lorebat/protocol";
import { bodyRecords, solveSky } from "../model/bodies.js";
import { compileEntity } from "../model/calendars.js";
import type { LoadedEntity } from "./load.js";

export function checkTimeline(entities: Map<string, LoadedEntity>, timeline: LoadedEntity, fail: (code: FatalProblem["code"], path: string, message: string) => void): void {
	const t = timeline.entity;
	const span = t["span"] as { min: number; max: number };
	if (span.min > span.max) fail("calendar", timeline.path, `has span min ${span.min} after max ${span.max}`);
	// The calendars' days, years and months come from the bodies they name.
	const sky = solveSky(bodyRecords([...entities.values()].map((l) => l.entity)));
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
		if (span.min > span.max) continue;
		const r = compileEntity(l.entity, t, sky);
		if (!r.ok) fail("calendar", l.path, `can't be computed: ${r.message}`);
	}
}
