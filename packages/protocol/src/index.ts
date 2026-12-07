// Types shared by the engine, the client and the storage adapter.
// Types only, no code: see docs/design/engine-boundary.md#layers.

/** A file as it crosses the boundary: a path relative to the project folder and its raw bytes. */
export interface ProjectFile {
	/** POSIX-style path relative to the project folder, such as `events/<uuid>.json`. */
	path: string;
	bytes: Uint8Array;
}

/** Error codes carried by `{ ok: false, error }` responses. */
export type ErrorCode =
	| "unknownEntity"
	| "invalidArgs"
	| "notOpen"
	| "notAProject"
	| "invalidProject"
	| "unsupportedVersion"
	| "staleToken"
	| "internal";

export interface EngineError {
	code: ErrorCode;
	message: string;
	data?: unknown;
}

/** Why a project can't be opened. See docs/format/specification.md#validity. */
export type FatalCode =
	/** Not valid UTF-8, or starts with a byte-order mark. */
	| "encoding"
	/** Not valid JSON, has duplicate keys, or is not a single object. */
	| "json"
	/** Fails its schema, including an unknown `type` or field. */
	| "schema"
	/** Written at a version this reader can't read. */
	| "version"
	/** A root entity is missing, appears twice, or doesn't match `project.json`. */
	| "root"
	/** Two entity files share a uuid. */
	| "duplicateUuid"
	/** A file that isn't allowed inside a typed folder. */
	| "strayFile";

export interface FatalProblem {
	code: FatalCode;
	/** The offending file. */
	path: string;
	message: string;
}

/** A version as written in every entity header. */
export interface Version {
	major: number;
	minor: number;
	patch: number;
}
