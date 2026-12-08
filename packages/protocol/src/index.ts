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

// ---------------------------------------------------------------------------
// Identifiers and entities

/** A lowercase canonical UUID. */
export type Uuid = string;

/** Every header `type`. */
export type EntityTypeName =
	| "project"
	| "timeline"
	| "wiki"
	| "settings"
	| "view"
	| "calendar"
	| "event"
	| "person"
	| "relationship"
	| "place"
	| "article"
	| "recurrence"
	| "binding"
	| "warning"
	| "filter"
	| "organization"
	| "state"
	| "language";

/** Types that can be an article's subject, and so have a page with or without an article. */
export type SubjectType = "person" | "place" | "event" | "organization" | "state" | "language";

/** Types that have a wiki page: subjects, and articles themselves (generic articles). */
export type PageType = SubjectType | "article";

/** An entity as stored, with its header. Plain data. */
export interface EntityData {
	uuid: Uuid;
	type: EntityTypeName;
	version: Version;
	[field: string]: unknown;
}

// ---------------------------------------------------------------------------
// Messages: docs/design/engine-boundary.md#messages

/** Lifecycle requests sent by the storage adapter, outside project history. */
export interface LifecycleRequests {
	/** Starts an open sequence. */
	"project.open.begin": { args: Record<string, never>; result: null };
	/** A chunk of files. Their buffers are transferred. */
	"project.open.files": { args: { files: ProjectFile[] }; result: null };
	/** Ends the open sequence and loads the project. */
	"project.open.end": { args: Record<string, never>; result: LoadSummary };
	/** Creates a new, empty project in memory. Every file is dirty, so the next batch writes it. */
	"project.create": { args: { name: string }; result: LoadSummary };
	"project.close": { args: Record<string, never>; result: null };
	/** Takes the dirty entities as one write batch. */
	"save.batch": { args: Record<string, never>; result: WriteBatch };
	/** Reports which paths of a batch were written. Failed paths become dirty again. */
	"save.written": { args: { batch: number; failed: string[] }; result: null };
}

export interface LoadSummary {
	projectName: string;
	/** Entity counts by type. */
	counts: Partial<Record<EntityTypeName, number>>;
	/** `file.misplaced` findings, as text, until checks run. */
	misplaced: string[];
}

export interface WriteBatch {
	batch: number;
	writes: ProjectFile[];
	deletes: string[];
}

export type Request =
	| { id: number; kind: "lifecycle"; name: keyof LifecycleRequests; args: unknown }
	| { id: number; kind: "command"; name: CommandName; args: unknown }
	| { id: number; kind: "query"; name: QueryName; args: unknown }
	| { id: number; kind: "subscribe"; name: QueryName; args: unknown }
	| { id: number; kind: "resubscribe"; sub: number; args: unknown }
	| { id: number; kind: "unsubscribe"; sub: number };

export type Response = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: EngineError };

export interface Push {
	sub: number;
	revision: number;
	result: unknown;
}

export type Notice = { notice: "dirty"; revision: number } | { notice: "warnings"; revision: number };

/** Any message from the engine. */
export type EngineMessage = Response | Push | Notice;

/**
 * The request side of an engine, as the storage adapter sees it. The client implements it,
 * so the adapter needs no import beyond this package.
 */
export interface EnginePort {
	lifecycle<N extends keyof LifecycleRequests>(name: N, args: LifecycleRequests[N]["args"], transfer?: ArrayBuffer[]): Promise<LifecycleRequests[N]["result"]>;
	onNotice(listener: (notice: Notice) => void): () => void;
}

// ---------------------------------------------------------------------------
// Commands: docs/design/engine-boundary.md#commands

export interface Commands {
	/** A generic article (`title`) or an entity's article (`subject`). Exactly one of the two. */
	"article.create": { title?: string; subject?: Uuid; body?: string };
	"article.setBody": { article: Uuid; body: string };
	/** A generic article's title, or the name of its subject. */
	"article.setTitle": { article: Uuid; title: string };
	/** A generic article's aliases, or its subject's. */
	"article.setAliases": { article: Uuid; aliases: string[] };
	/**
	 * Attaches a subject to a generic article (`subject` a uuid) or detaches it (`null`).
	 * On attach, `keepNames` adds the article's title and aliases to the entity's aliases.
	 */
	"article.setSubject": { article: Uuid; subject: Uuid | null; keepNames?: boolean };
	"article.delete": { article: Uuid; token?: string };
	"wiki.setHome": { article: Uuid };
	"wiki.setHeader": { article: Uuid | null };
	"wiki.setSidebar": { article: Uuid | null };
	"history.undo": Record<string, never>;
	"history.redo": Record<string, never>;
}

export type CommandName = keyof Commands;

export type PromptKind = "createStubs" | "clearBounds" | "replaceBirthDeath" | "shrinkRange" | "orphanArticle" | "removeParticipant" | "clearWikiRole";

export interface Prompt {
	kind: PromptKind;
	/** The entities involved. */
	subjects: Uuid[];
	/** A sentence the UI may show as is. */
	message: string;
}

export type CommandResult =
	| { status: "committed"; revision: number; created: Uuid[]; changed: Uuid[]; deleted: Uuid[]; warnings: Uuid[] }
	| { status: "needsConfirmation"; token: string; prompt: Prompt }
	| { status: "rejected"; reason: string; rule?: string; explanation: string; subjects: Uuid[] };

// ---------------------------------------------------------------------------
// Queries: docs/design/engine-boundary.md#catalog

/** A page in a list: an article, or a subject entity with or without one. */
export interface PageRef {
	/** The page's id: the subject for an article with a subject, else the article. */
	id: Uuid;
	type: PageType;
	/** The article, or null for a virtual page. */
	article: Uuid | null;
	title: string;
}

/** How an entity link in a body resolves. */
export type LinkTarget =
	/** A page: open `page` on click. */
	| { kind: "page"; type: PageType; name: string; page: Uuid }
	/** Another existing entity (a calendar, a binding…): shown as plain text. */
	| { kind: "other"; type: EntityTypeName; name: string }
	| { kind: "missing" };

/** A body as shown, with its links resolved. */
export interface RenderedBody {
	article: Uuid;
	body: string;
}

export type PanelItem = { kind: "text"; text: string } | { kind: "ref"; id: Uuid; type: EntityTypeName; name: string; page: Uuid | null };

export interface PanelRow {
	label: string;
	items: PanelItem[];
}

export interface PanelSection {
	heading: string;
	rows: PanelRow[];
}

export interface Page {
	/** The page's id, as in PageRef. */
	id: Uuid;
	type: PageType;
	article: Uuid | null;
	/** The subject, for a page about an entity. */
	subject: Uuid | null;
	title: string;
	aliases: string[];
	/** The body, `""` for an article with no body, and null for a virtual page. */
	body: string | null;
	/** The structured panel. Empty for a generic article. */
	panel: PanelSection[];
	backlinks: PageRef[];
	/** The article's roles in wiki.json. */
	roles: { home: boolean; header: boolean; sidebar: boolean };
	header: RenderedBody | null;
	sidebar: RenderedBody | null;
	/** Every entity link in the body, header and sidebar, resolved. */
	links: Record<Uuid, LinkTarget>;
}

export interface SearchHit {
	page: PageRef;
	/** Where the text matched. */
	match: "title" | "alias" | "body";
	/** The alias that matched, or a body excerpt. */
	detail?: string;
}

export interface WikiInfo {
	projectName: string;
	home: Uuid;
	header: Uuid | null;
	sidebar: Uuid | null;
	revision: number;
	canUndo: boolean;
	canRedo: boolean;
}

export interface Queries {
	"wiki.info": { args: Record<string, never>; result: WikiInfo };
	/** `id` is an article or a subject entity. */
	"article.page": { args: { id: Uuid }; result: Page };
	"article.backlinks": { args: { id: Uuid }; result: PageRef[] };
	"article.list": { args: { types?: PageType[] }; result: PageRef[] };
	search: { args: { text: string; types?: PageType[]; limit?: number }; result: SearchHit[] };
	/** Display names for link targets, for the editor's folded links. */
	"links.resolve": { args: { ids: Uuid[] }; result: Record<Uuid, LinkTarget> };
	"entity.get": { args: { ids: Uuid[] }; result: (EntityData | null)[] };
}

export type QueryName = keyof Queries;
