// Reading a project folder: docs/format/specification.md#projects through #validity.
//
// This is the pure part of opening a project. It takes every file as bytes and returns either
// the parsed entities, or the fatal problems that stop the project from opening. It does not
// build indexes or run checks; it only reports what the format itself defines, including the
// `file.misplaced` findings, which become warnings once checks run.
import type { FatalProblem, ProjectFile } from "@lorebat/protocol";
import { decodeUtf8 } from "./decode.js";
import { JsonError, parseJson, type JsonValue } from "./json.js";
import { classifyPath, isRootType, ROOT_FILES, type EntityType, type RootType } from "./layout.js";
import { validateEntity } from "./schema.js";
import { checkVersion } from "./version.js";
import { checkTimeline } from "./timeline-check.js";
import type { Version } from "@lorebat/protocol";

export interface Entity {
	uuid: string;
	type: EntityType;
	version: Version;
	[field: string]: unknown;
}

export interface LoadedEntity {
	/** The path the entity was read from. */
	path: string;
	entity: Entity;
}

export interface Misplaced {
	path: string;
	uuid: string;
	reason: string;
}

export type LoadResult =
	| {
			ok: true;
			/** Every entity, keyed by its uuid. */
			entities: Map<string, LoadedEntity>;
			/** Article bodies, keyed by the article uuid in their file name. */
			bodies: Map<string, string>;
			/** Files whose name or folder doesn't match their header (`file.misplaced`). */
			misplaced: Misplaced[];
	  }
	| { ok: false; kind: "notAProject"; message: string }
	| { ok: false; kind: "invalidProject"; problems: FatalProblem[] };

export const FORMAT_MARKER = "lorebat";

export function loadProject(files: readonly ProjectFile[]): LoadResult {
	const byPath = new Map(files.map((f) => [f.path, f]));

	const marker = checkMarker(byPath.get("project.json"));
	if (!marker.ok) return { ok: false, kind: "notAProject", message: marker.message };

	const problems: FatalProblem[] = [];
	const fail = (code: FatalProblem["code"], path: string, message: string) => problems.push({ code, path, message: `${path} ${message}` });

	const entities = new Map<string, LoadedEntity>();
	const roots = new Map<RootType, LoadedEntity>();
	const bodies = new Map<string, string>();
	const bodyPaths: { stem: string; path: string }[] = [];
	const entityStems = new Set<string>();
	const misplaced: Misplaced[] = [];

	for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
		const kind = classifyPath(file.path);
		if (kind.kind === "ignored") continue;
		if (kind.kind === "stray") {
			fail("strayFile", file.path, "is not allowed inside a typed folder");
			continue;
		}
		const decoded = decodeUtf8(file.bytes);
		if (!decoded.ok) {
			fail("encoding", file.path, decoded.message);
			continue;
		}
		if (kind.kind === "body") {
			bodyPaths.push({ stem: kind.stem, path: file.path });
			bodies.set(kind.stem, decoded.text);
			continue;
		}

		const parsed = parseEntity(decoded.text);
		if (!parsed.ok) {
			fail(parsed.code, file.path, parsed.message);
			continue;
		}
		const entity = parsed.entity;
		const uuid = entity.uuid;

		const prior = entities.get(uuid);
		if (prior) {
			fail("duplicateUuid", file.path, `has uuid ${uuid}, which ${prior.path} already has`);
			continue;
		}
		const loaded: LoadedEntity = { path: file.path, entity };
		entities.set(uuid, loaded);

		if (kind.kind === "root") {
			if (entity.type !== kind.type) {
				fail("root", file.path, `has type ${JSON.stringify(entity.type)}, but must be the ${kind.type} entity`);
				continue;
			}
			roots.set(kind.type, loaded);
			continue;
		}

		// A typed folder.
		entityStems.add(kind.stem);
		if (isRootType(entity.type)) {
			fail("root", file.path, `is a second ${entity.type} entity; a project has exactly one, in ${rootFileFor(entity.type)}`);
			continue;
		}
		if (entity.type !== kind.type) {
			misplaced.push({ path: file.path, uuid, reason: `has type ${entity.type}, but sits in ${kind.folder}/` });
		} else if (kind.stem !== uuid) {
			misplaced.push({ path: file.path, uuid, reason: `is named ${kind.stem}, but its uuid is ${uuid}` });
		}
	}

	for (const { stem, path } of bodyPaths) {
		if (!entityStems.has(stem)) fail("strayFile", path, `is an article body without articles/${stem}.json`);
	}

	checkRoots(roots, fail);

	const timeline = roots.get("timeline");
	if (problems.length === 0 && timeline) checkTimeline(entities, timeline, fail);

	if (problems.length > 0) return { ok: false, kind: "invalidProject", problems };
	return { ok: true, entities, bodies, misplaced };
}

type ParseResult = { ok: true; entity: Entity } | { ok: false; code: "json" | "version" | "schema"; message: string };

/** Parses one entity file: JSON, then its header version, then its schema. */
export function parseEntity(text: string): ParseResult {
	let value: JsonValue;
	try {
		value = parseJson(text);
	} catch (e) {
		if (e instanceof JsonError) return { ok: false, code: "json", message: `is not valid JSON: ${e.message}` };
		throw e;
	}
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return { ok: false, code: "json", message: "is not a single JSON object" };
	}
	// The version is checked before the schema: a newer file is reported as newer,
	// not as failing a schema this reader doesn't have.
	const version = value["version"];
	if (isVersion(version)) {
		const check = checkVersion(version);
		if (!check.ok) return { ok: false, code: "version", message: check.message };
	}
	const valid = validateEntity(value);
	if (!valid.ok) return { ok: false, code: "schema", message: valid.message };
	return { ok: true, entity: value as unknown as Entity };
}

function isVersion(v: unknown): v is Version {
	if (typeof v !== "object" || v === null) return false;
	const r = v as Record<string, unknown>;
	return Number.isInteger(r["major"]) && Number.isInteger(r["minor"]) && Number.isInteger(r["patch"]);
}

/** A folder is a Lorebat project iff its project.json is an object with type "project" and the format marker. */
function checkMarker(file: ProjectFile | undefined): { ok: true } | { ok: false; message: string } {
	const no = (why: string) => ({ ok: false as const, message: `Not a Lorebat project: ${why}.` });
	if (!file) return no("there is no project.json");
	const decoded = decodeUtf8(file.bytes);
	if (!decoded.ok) return no(`project.json ${decoded.message}`);
	let value: JsonValue;
	try {
		value = parseJson(decoded.text);
	} catch (e) {
		if (e instanceof JsonError) return no(`project.json is not valid JSON (${e.message})`);
		throw e;
	}
	if (typeof value !== "object" || value === null || Array.isArray(value)) return no("project.json is not a JSON object");
	if (value["type"] !== "project" || value["format"] !== FORMAT_MARKER) {
		return no(`project.json lacks "type": "project" and "format": "${FORMAT_MARKER}"`);
	}
	return { ok: true };
}

function checkRoots(roots: Map<RootType, LoadedEntity>, fail: (code: "root", path: string, message: string) => void): void {
	for (const [file, type] of Object.entries(ROOT_FILES)) {
		if (!roots.has(type)) fail("root", file, "is missing or invalid");
	}
	const project = roots.get("project");
	if (!project) return;
	for (const type of ["timeline", "wiki", "settings", "view"] as const) {
		const ref = project.entity[type];
		const root = roots.get(type);
		if (root && typeof ref === "string" && ref !== root.entity.uuid) {
			fail("root", root.path, `has uuid ${root.entity.uuid}, but project.json's ${type} is ${ref}`);
		}
	}
}

function rootFileFor(type: RootType): string {
	return Object.entries(ROOT_FILES).find(([, t]) => t === type)![0];
}
