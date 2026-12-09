// The project folder layout: docs/format/specification.md#layout.

export const ROOT_FILES = {
	"project.json": "project",
	"timeline.json": "timeline",
	"wiki.json": "wiki",
	"settings.json": "settings",
	"view.json": "view",
} as const;

export type RootType = (typeof ROOT_FILES)[keyof typeof ROOT_FILES];

export const TYPED_FOLDERS = {
	calendars: "calendar",
	events: "event",
	people: "person",
	relationships: "relationship",
	places: "place",
	articles: "article",
	recurrences: "recurrence",
	bindings: "binding",
	warnings: "warning",
	filters: "filter",
	organizations: "organization",
	states: "state",
	languages: "language",
	bodies: "body",
} as const;

export type TypedFolder = keyof typeof TYPED_FOLDERS;
export type TypedType = (typeof TYPED_FOLDERS)[TypedFolder];
export type EntityType = RootType | TypedType;

const ROOT_TYPES = new Set<string>(Object.values(ROOT_FILES));

export function isRootType(type: string): type is RootType {
	return ROOT_TYPES.has(type);
}

/** The folder for an entity type, or the fixed file name for a root type. */
export function pathFor(type: EntityType, uuid: string): string {
	for (const [file, t] of Object.entries(ROOT_FILES)) if (t === type) return file;
	for (const [folder, t] of Object.entries(TYPED_FOLDERS)) if (t === type) return `${folder}/${uuid}.json`;
	throw new Error(`unknown entity type ${type}`);
}

export function articleBodyPath(uuid: string): string {
	return `articles/${uuid}.md`;
}

/** What a path in the project folder is. */
export type PathKind =
	| { kind: "root"; type: RootType }
	| { kind: "entity"; folder: TypedFolder; type: TypedType; stem: string }
	| { kind: "body"; stem: string }
	| { kind: "ignored" }
	| { kind: "stray" };

/**
 * Classifies a path relative to the project folder.
 *
 * - Entries whose name starts with "." are ignored at any depth.
 * - Unknown entries at the root are ignored.
 * - Inside a typed folder, only `<name>.json` (and `<name>.md` in `articles/`) are allowed;
 *   anything else, including subfolders, is stray, which is fatal.
 */
export function classifyPath(path: string): PathKind {
	const parts = path.split("/");
	if (parts.some((p) => p.startsWith("."))) return { kind: "ignored" };
	const [first, ...rest] = parts;
	if (first === undefined) return { kind: "ignored" };
	if (rest.length === 0) {
		return Object.hasOwn(ROOT_FILES, first) ? { kind: "root", type: ROOT_FILES[first as keyof typeof ROOT_FILES] } : { kind: "ignored" };
	}
	if (!Object.hasOwn(TYPED_FOLDERS, first)) return { kind: "ignored" };
	const folder = first as TypedFolder;
	if (rest.length !== 1) return { kind: "stray" };
	const name = rest[0]!;
	if (name.endsWith(".json") && name.length > 5) {
		return { kind: "entity", folder, type: TYPED_FOLDERS[folder], stem: name.slice(0, -5) };
	}
	if (folder === "articles" && name.endsWith(".md") && name.length > 3) {
		return { kind: "body", stem: name.slice(0, -3) };
	}
	return { kind: "stray" };
}
