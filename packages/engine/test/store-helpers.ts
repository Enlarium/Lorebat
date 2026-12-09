import type { ProjectFile, Uuid } from "@lorebat/protocol";
import { loadProject, type Entity } from "../src/io/load.js";
import { Store } from "../src/model/store.js";
import { CURRENT_VERSION } from "../src/io/version.js";
import { readFixture } from "./helpers.js";

/** A store opened from files, as the engine opens one. */
export function storeOf(files: ProjectFile[] = readFixture("minimal")): Store {
	const loaded = loadProject(files);
	if (!loaded.ok) throw new Error(JSON.stringify(loaded));
	const project = [...loaded.entities.values()].find((l) => l.entity.type === "project")!.entity;
	return new Store(
		{ project: project.uuid, wiki: project["wiki"] as Uuid },
		[...loaded.entities.values()].map((l) => [l.entity, l.path] as [Entity, string]),
		loaded.bodies,
	);
}

/** An event file with exact start and end days. */
export function eventFile(uuid: string, name: string, start: number, end = start, extra: Record<string, unknown> = {}): string {
	return JSON.stringify({
		uuid,
		type: "event",
		version: { ...CURRENT_VERSION },
		name,
		kind: "general",
		start: { state: "exact", day: start },
		end: { state: "exact", day: end },
		description: "",
		tags: [],
		participants: [],
		places: [],
		...extra,
	});
}
