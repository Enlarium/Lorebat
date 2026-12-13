// Types shared by the engine, the client and the storage adapter.
// Types only, no code: see docs/app/architecture.md#layers.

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

/** Why a project can't be opened. See docs/format/validity.md. */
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
	| "strayFile"
	/** The timeline or one of its calendars can't be computed. */
	| "calendar";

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
	| "language"
	| "body";

/** Types that can be an article's subject, and so have a page with or without an article. */
export type SubjectType = "person" | "place" | "event" | "organization" | "state" | "language" | "body";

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
// Messages: docs/app/protocol.md#messages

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
// Commands: docs/app/commands.md

/** A time point as stored (schemas/objects/time-point.schema.json). `t` is an instant: whole SI seconds from t = 0. */
export type TimePoint =
	| { state: "exact"; t: number }
	| { state: "indeterminate"; dir: "past" | "future" }
	| { state: "bounded"; start: TimePointEndpoint; end: TimePointEndpoint }
	| { state: "unknown" };

export type TimePointEndpoint = { state: "exact"; t: number } | { state: "indeterminate"; dir: "past" | "future" };

export interface MonthDraft {
	/** Permanent: keep it when renaming or reordering, so dates stay in their month. */
	id: Uuid;
	name: string;
	length?: number;
	intercalary?: boolean;
	leap?: boolean;
	attach?: "previous" | "next";
}

export type YearNumberingDraft =
	| { kind: "astronomical" }
	| { kind: "era"; before: string; after: string }
	| { kind: "eras"; boundaries: { name: string; event: Uuid; firstYear?: number }[]; before?: string };

/** Every field of a calendar entity except its header (schemas/entities/calendar.schema.json). */
export interface CalendarDraft {
	name: string;
	kind: "solar" | "lunar" | "lunisolar";
	intercalation: "rules" | "mean";
	/** A body orbiting a star: its orbital period is the calendar's year. */
	body?: Uuid;
	/** A body orbiting `body` (or, without one, a body that orbits a star): its synodic period is the month. */
	satellite?: Uuid;
	align?: "cycles" | "manual";
	phaseNano?: number;
	/** The instant, s, at which year `epochYear` begins; the calendar counts its days from it. */
	epoch: number;
	epochYear: number;
	epochWeekday: number;
	yearNumbering: YearNumberingDraft;
	range: { minYear: number; maxYear: number };
	months: MonthDraft[];
	leapMonth?: Uuid;
	yearStart?: "onOrAfter" | "nearest" | "onOrBefore";
	weekdays: string[];
	leapRules: { every: number; offset: number; month: Uuid; days: number }[];
}

/** keepMoments: instants stay, labels may change. keepLabels: instants move to keep their dates. */
export type CalendarEditMode = "keepMoments" | "keepLabels";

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
	/** A new calendar, a copy of `template` (fresh month ids) or a simple default; added last to the timeline. */
	"calendar.create": { name: string; template?: Uuid };
	/** Replaces a calendar's fields (docs/format/calendars/editing.md). May ask shrinkRange. */
	"calendar.edit": { calendar: Uuid; value: CalendarDraft; mode: CalendarEditMode; token?: string };
	"calendar.delete": { calendar: Uuid; token?: string };
	/** Sets the timeline's first and last instants, s. May ask shrinkRange. */
	"timeline.setSpan": { min: number; max: number; token?: string };
	/** The calendar a view shows dates in, or null for the counter. Saved in view.json. */
	"view.setDisplay": { view: DisplayView; calendar: Uuid | null };
	/** The current-day and inspection cursors, instants, clamped to the span. Saved in view.json. */
	"view.setCursors": { current: number; inspection: number | null };
	/** A general event. `name` must not be blank. */
	"event.create": { name: string; start: TimePoint; end: TimePoint; category?: string; tags?: string[]; description?: string };
	"event.setStart": { event: Uuid; point: TimePoint };
	"event.setEnd": { event: Uuid; point: TimePoint };
	"event.setName": { event: Uuid; name: string };
	/** Only the fields given change; an empty category removes it. */
	"event.setDetails": { event: Uuid; category?: string; tags?: string[]; description?: string };
	/** Deletes a general event; a birth or death is set to unknown instead. */
	"event.delete": { event: Uuid; token?: string };
	/*
	 * Body commands can change the day of calendars kept on a body, or the year or month of mean
	 * calendars that follow bodies. That is a calendar edit: without `mode` such a change is
	 * rejected with reason needsMode, and `mode` applies as in calendar.edit.
	 */
	/** A body. A system's central body has no parent and no orbit; every other body has both, except that a belt has no orbit. */
	"body.create": { draft: BodyDraft; mode?: CalendarEditMode; token?: string };
	/** Replaces a body's stored values, its parent and pins included. One undo step. */
	"body.edit": { body: Uuid; draft: BodyDraft; mode?: CalendarEditMode; token?: string };
	/** Moves a body under another. Refuses loops and a central body, which has no orbit. */
	"body.setParent": { body: Uuid; parent: Uuid; mode?: CalendarEditMode; token?: string };
	/**
	 * Turns a star into a remnant (a white dwarf takes its mass from the initial–final mass relation,
	 * a neutron star 1.4 M☉, a black hole the star's mass) with its cooling age, or a body into a
	 * ring spread ±20 % about its orbit around its parent.
	 */
	"body.convert": { body: Uuid; to: RemnantType | "ring"; mode?: CalendarEditMode; token?: string };
	/** Deletes a body; refuses one a calendar follows. With bodies orbiting it asks deleteSubtree. */
	"body.delete": { body: Uuid; mode?: CalendarEditMode; token?: string };
	/** A person with an unknown birth and a death by the project's default, both new events. Created: the person. */
	"person.create": { name: string };
	/**
	 * A dating, betrothed or married relationship between people, or a parent relationship. Its start
	 * is a new event of unknown time ("Wedding", "Began dating", "Betrothal", "Adoption"), except a
	 * biological parent's, which is the child's birth. Created: the relationship.
	 */
	"relationship.create": RelationshipCreate;
	"history.undo": Record<string, never>;
	"history.redo": Record<string, never>;
}

export type RelationshipCreate =
	| { kind: "dating" | "betrothed" | "married"; people: Uuid[] }
	| { kind: "parent"; parent: Uuid; child: Uuid; nature?: "biological" | "adoptive" | "other" };

export type CommandName = keyof Commands;

export type PromptKind = "createStubs" | "clearBounds" | "replaceBirthDeath" | "shrinkRange" | "orphanArticle" | "removeParticipant" | "clearWikiRole" | "deleteSubtree";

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
// Queries: docs/app/queries.md#catalog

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

/** Where a live value's entity comes from, the first part of its path. */
export type ValueNamespace = "astronomy" | "calendar" | "people" | "events";

/** A live value as shown. */
export interface ValueTarget {
	/** `<namespace>.<name>.<field>` as the entity is named now; null when it is gone. */
	path: string | null;
	/** Null when the entity, the field or its value isn't there. */
	text: string | null;
	/** The entity's page, if it has one. */
	page: Uuid | null;
}

/** An entity articles can take values from. */
export interface ValueEntity {
	uuid: Uuid;
	namespace: ValueNamespace;
	name: string;
	/** Tells entities of one name apart. */
	detail: string;
	fields: { field: string; text: string | null }[];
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
	/** Every live value in the body, header and sidebar, by `<uuid>#<field>`. */
	values: Record<string, ValueTarget>;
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

/** The spacing of date ticks, chosen by the UI from its zoom. */
export type Granularity =
	| { unit: "day"; step: number }
	| { unit: "week"; step: 1 }
	| { unit: "month"; step: number }
	| { unit: "year"; step: number };

export interface Tick {
	/** The first second of the tick's day. */
	t: number;
	label: string;
	major: boolean;
}

export interface CalendarTicks {
	ticks: Tick[];
	/** The last instant before the calendar's range, when the window reaches before it; else null. */
	before: number | null;
	/** The first instant after the calendar's range, when the window reaches after it; else null. */
	after: number | null;
	calendarName: string;
}

/**
 * A calendar's compiled tables and names, for the pure calendar leaf module on the UI side.
 * Structurally the leaf's `CalendarView`. Fetch it once per `key`; never subscribe to it.
 */
/** A draft calendar compiled, or why it can't be. */
export type CalendarPreview = { ok: true; view: CompiledCalendarData["view"] } | { ok: false; problems: string[] };

export interface CompiledCalendarData {
	calendar: Uuid;
	key: string;
	view: {
		tables: {
			firstYear: number;
			years: number;
			yearStart: Int32Array;
			monthsBefore: Float64Array;
			yearPattern: Uint32Array;
			patterns: Int32Array;
			monthCount: number;
			monthFlags: Uint8Array;
			epochDay: number;
			epochYear: number;
			epochWeekday: number;
			weekdays: number;
			minYear: number;
			maxYear: number;
			spanMin: number;
			spanMax: number;
		};
		names: {
			calendarName: string;
			months: { name: string; intercalary: boolean; leap: boolean; attach: "previous" | "next" }[];
			weekdays: string[];
			numbering:
				| { kind: "astronomical" }
				| { kind: "era"; before: string; after: string }
				| { kind: "eras"; before: string | null; eras: { startDay: number; name: string; firstYear: number }[] };
		};
		/** The calendar's day 0 begins at `epoch`, s; each day lasts `dayNs` nanoseconds. */
		clock: { epoch: number; dayNs: number };
	};
}

/** The views that display dates. */
export type DisplayView = "timeline" | "astronomy" | "wiki";

// ---------------------------------------------------------------------------
// Timeline: docs/timeline/view.md

/** A filter expression (schemas/objects/filter-expr.schema.json). */
export type FilterExpr =
	| { and: FilterExpr[] }
	| { or: FilterExpr[] }
	| { not: FilterExpr }
	| { participant: Uuid }
	| { place: Uuid }
	| { category: string }
	| { tag: string }
	| { filter: Uuid };

/** How one of an event's points is drawn, in instants. These may be the sentinels ∓(2⁵³ − 1) (past, future). */
export type PointGlyph =
	| { kind: "exact"; t: number }
	/** A shaded range; `mid` is its middle instant, or null when an end is indeterminate. */
	| { kind: "bounded"; lo: number; hi: number; mid: number | null }
	| { kind: "indeterminate"; dir: "past" | "future" };

export interface WindowItem {
	event: Uuid;
	name: string;
	eventKind: "general" | "birth" | "death";
	/** The event's extent: low(start) to high(end). */
	lo: number;
	hi: number;
	/** Sub-column within the strand, from 0. */
	column: number;
	start: PointGlyph;
	/** Null when the end is the same as the start. */
	end: PointGlyph | null;
}

/** Events too close to draw apart, shown as one marker. Identified by the instants it covers. */
export interface WindowCluster {
	lo: number;
	hi: number;
	count: number;
	column: number;
	events: Uuid[];
}

export interface StrandWindow {
	/** Events matching the strand (and the global filter) that the timeline shows, in all of time. */
	shown: number;
	/** Matching events with an unknown start or end, which the timeline can't show. */
	unknown: number;
	/** Sub-columns used by the items and clusters in this window. */
	columns: number;
	items: WindowItem[];
	clusters: WindowCluster[];
}

export interface TimelineWindowArgs {
	from: number;
	to: number;
	globalFilter: FilterExpr | null;
	/** One to four strands. `expanded` lists instant ranges [lo, hi] whose clusters were opened. */
	strands: { filter: FilterExpr | null; expanded: [number, number][] }[];
	/** The fewest seconds apart two markers can be and still be drawn apart. An integer, at least 1. */
	resolution: number;
	/** The smallest group that becomes a cluster. Default 2. */
	minClusterSize?: number;
}

export interface TimelineWindow {
	from: number;
	to: number;
	resolution: number;
	strands: StrandWindow[];
	/** Exact instants of the shown events in the window, sorted and unique, for cursor snapping. */
	snaps: number[];
}

export interface TimelineInfo {
	/** The first and last instants, s. */
	span: { min: number; max: number };
	/**
	 * The timeline's calendars in order. `key` changes when `calendar.compiled` would. `body` and
	 * `satellite` are what it follows. All lengths are SI seconds: `day` the calendar's day, `year`
	 * and `month` the cycles it follows, `meanYear` and `meanMonth` its own mean year and month.
	 * `week` is a number of days.
	 */
	calendars: { id: Uuid; name: string; key: string; mean: boolean; body: Uuid | null; satellite: Uuid | null; day: number; year: number | null; month: number | null; meanYear: number; meanMonth: number; week: number }[];
	/** The calendar each view shows dates in, or null for the counter. */
	display: { timeline: Uuid | null; astronomy: Uuid | null; wiki: Uuid | null };
	globalFilter: FilterExpr | null;
	globalLabel: string | null;
	strands: { filter: FilterExpr | null; label: string }[];
	cursors: { current: number; inspection: number | null };
	locked: boolean;
	snap: boolean;
	/** The earliest and latest real instants of any shown event, or null if there are none. */
	extent: { min: number; max: number } | null;
}

export interface Queries {
	"wiki.info": { args: Record<string, never>; result: WikiInfo };
	"timeline.info": { args: Record<string, never>; result: TimelineInfo };
	"timeline.window": { args: TimelineWindowArgs; result: TimelineWindow };
	"calendar.ticks": { args: { calendar: Uuid; from: number; to: number; granularity: Granularity }; result: CalendarTicks };
	"calendar.compiled": { args: { calendar: Uuid }; result: CompiledCalendarData };
	/** Compiles a draft without storing it, for the calendar editor. `calendar` is the one being edited, if any. */
	"calendar.preview": { args: { draft: CalendarDraft; calendar?: Uuid }; result: CalendarPreview };
	/** `id` is an article or a subject entity. */
	"article.page": { args: { id: Uuid }; result: Page };
	"article.backlinks": { args: { id: Uuid }; result: PageRef[] };
	"article.list": { args: { types?: PageType[] }; result: PageRef[] };
	search: { args: { text: string; types?: PageType[]; limit?: number }; result: SearchHit[] };
	/** Display names for link targets, for the editor's folded links. */
	"links.resolve": { args: { ids: Uuid[] }; result: Record<Uuid, LinkTarget> };
	/** Live values by `<uuid>#<field>`, for the editor. */
	"values.resolve": { args: { refs: string[] }; result: Record<string, ValueTarget> };
	/** Every entity with values, for autocomplete. */
	"values.catalog": { args: Record<string, never>; result: ValueEntity[] };
	"entity.get": { args: { ids: Uuid[] }; result: (EntityData | null)[] };
	/** Every system and body, with what follows from them. */
	"astronomy.info": { args: Record<string, never>; result: AstronomyInfo };
	/** Where the bodies of one system are at an instant, s (fractions allowed), for the orrery. */
	"astronomy.positions": { args: { system: Uuid; t: number }; result: AstronomyPositions };
	/** The distance between two bodies at an instant, and over `span` seconds from it. */
	"astronomy.distance": { args: { a: Uuid; b: Uuid; t: number; span?: number }; result: AstronomyDistance };
	/** The other bodies of the observer's system as seen from it at an instant: from its center, or from a place on it (degrees). */
	"astronomy.sky": { args: { observer: Uuid; t: number; lat?: number; lon?: number }; result: AstronomySky };
	/** Eclipses and transits seen from a body and its moons between two instants, s. */
	"astronomy.eclipses": { args: { observer: Uuid; from: number; to: number }; result: AstronomyEclipses };
	/** The family tree rooted at one person, as it stands on a day: docs/requirements/family-tree.md. */
	"familyTree.at": { args: FamilyTreeArgs; result: FamilyTree };
}

// ---------------------------------------------------------------------------
// Family tree: docs/requirements/family-tree.md#query

export interface FamilyTreeArgs {
	/** An instant, s: the active cursor's day. */
	day: number;
	root: Uuid;
	/** Generations above and below the root. Default 3 and 2. */
	up?: number;
	down?: number;
	/** People whose relatives beyond the depth are shown. */
	expanded?: Uuid[];
	showEnded?: boolean;
}

export type FamilyHolds = "yes" | "maybe" | "ended";
export interface FamilyEnd {
	by: "event" | "death";
	event?: Uuid;
}

export interface FamilyTree {
	root: Uuid;
	/** In order: by generation, then left to right. */
	people: {
		id: Uuid;
		name: string;
		life: "alive" | "unborn" | "dead" | "maybe";
		/** 0 for the root, negative above, positive below. */
		generation: number;
		/** Relatives left out by the depth. */
		hidden: { up: number; down: number };
	}[];
	unions: { id: Uuid; relationship: Uuid; spouses: Uuid[]; holds: FamilyHolds; ended?: FamilyEnd }[];
	parentLinks: {
		id: Uuid;
		relationship: Uuid;
		parent: Uuid;
		child: Uuid;
		nature: "biological" | "adoptive" | "other";
		holds: FamilyHolds;
		union?: Uuid;
		ended?: FamilyEnd;
	}[];
}

export type QueryName = keyof Queries;

// ---------------------------------------------------------------------------
// Astronomy: docs/astronomy/README.md

export type BodyClass = "star" | "remnant" | "giant" | "terrestrial" | "minor" | "belt";
export type RemnantType = "whiteDwarf" | "neutronStar" | "blackHole";
export type GiantType = "gasGiant" | "iceGiant" | "brownDwarf";
export type MinorType = "asteroid" | "comet" | "smallMoon";
export type BeltType = "belt" | "ring";
export type BodySubtype = RemnantType | GiantType | MinorType | BeltType;
export type FormationOrigin = "native" | "captured" | "impact" | "accreted" | "artificial";
export type MinorMaterial = "comet" | "carbonaceous" | "stony" | "metallic";
export type BeltComposition = "ice" | "rock" | "carbonaceous" | "metal" | "mixed";
export type RotationMode = "free" | "locked" | "resonant";

export type MassUnit = "kg" | "earthMass" | "jupiterMass" | "solarMass";
export type LengthUnit = "m" | "km" | "earthRadius" | "jupiterRadius" | "solarRadius" | "au";
export type TimeUnit = "ms" | "s" | "h" | "earthDay" | "julianYear" | "megayear" | "gigayear";
export type LuminosityUnit = "W" | "solarLuminosity" | "bolometricMagnitude";
export type TemperatureUnit = "K" | "celsius";
export type PressureUnit = "Pa" | "kPa" | "bar" | "atm";
export type MagneticFieldUnit = "gauss" | "tesla";
export type MassRateUnit = "kgPerS" | "solarMassPerYear";
export type DensityUnit = "kgPerM3" | "gPerCm3";
export type AccelerationUnit = "mPerS2" | "standardGravity";
export type SpeedUnit = "mPerS" | "kmPerS";
export type QuantityUnit = MassUnit | LengthUnit | TimeUnit | LuminosityUnit | TemperatureUnit | PressureUnit | MagneticFieldUnit | MassRateUnit | DensityUnit | AccelerationUnit | SpeedUnit;

/** An exact decimal m × 10^e. */
export interface Decimal {
	m: number;
	e: number;
}

/** An exact decimal in a unit (docs/format/quantities.md). */
export interface Quantity<U extends QuantityUnit = QuantityUnit> extends Decimal {
	unit: U;
}

/**
 * A solving group's stored inputs: each is pinned (listed in `pinned`, least recently edited
 * first) or a default (stored but not listed). Values not stored are derived.
 */
export interface Pins<F extends string> {
	pinned?: F[];
}

/** The class's physical solving group (docs/astronomy/solving.md). */
export interface BulkDraft extends Pins<BulkField> {
	mass?: Quantity<MassUnit>;
	/** Mean radius. */
	radius?: Quantity<LengthUnit>;
	luminosity?: Quantity<LuminosityUnit>;
	/** Effective temperature. */
	temperature?: Quantity<TemperatureUnit>;
	/** Letter and subclass, such as "G2". */
	spectralType?: string;
	density?: Quantity<DensityUnit>;
	gravity?: Quantity<AccelerationUnit>;
	escapeVelocity?: Quantity<SpeedUnit>;
	coreMassFraction?: Decimal;
	waterFraction?: Decimal;
}
export type BulkField = "mass" | "radius" | "luminosity" | "temperature" | "spectralType" | "density" | "gravity" | "escapeVelocity" | "coreMassFraction" | "waterFraction";

export type OrbitField = "semiMajorAxis" | "period" | "eccentricity" | "periapsis" | "apoapsis";

/** An orbit: its shape is a solving group of two inputs; the angles and epoch are plain values. */
export interface OrbitDraft extends Pins<OrbitField> {
	semiMajorAxis?: Quantity<LengthUnit>;
	period?: Quantity<TimeUnit>;
	eccentricity?: Decimal;
	periapsis?: Quantity<LengthUnit>;
	apoapsis?: Quantity<LengthUnit>;
	/** Degrees, from the parent's equator for a moon, from the central body's equator otherwise. */
	inclination?: Decimal;
	ascendingNode?: Decimal;
	periapsisArgument?: Decimal;
	meanAnomaly?: Decimal;
	/** The instant, s, the mean anomaly and the prime meridian hold at; absent, t = 0. */
	epoch?: number;
}

export type SpinField = "period" | "solarDay";

/** Rotation: free rotation takes one of period and solarDay; locked and resonant take neither. */
export interface SpinDraft extends Pins<SpinField> {
	mode?: RotationMode;
	/** p rotations per q orbits, when resonant. */
	resonance?: { p: number; q: number };
	/** Sidereal rotation period. */
	period?: Quantity<TimeUnit>;
	/** Mean solar day, against the nearest luminous ancestor. */
	solarDay?: Quantity<TimeUnit>;
	/** A prograde solar day longer than the year: the body spins slower than it orbits. */
	slowBranch?: boolean;
	/** Degrees, 0 to 180; above 90 the rotation is retrograde. */
	axialTilt?: Decimal;
	/** Degrees: the true anomaly at the northern summer solstice, where the north pole leans most toward what the body orbits. */
	tiltDirection?: Decimal;
	/** Degrees: the prime meridian's angle east of the equinox at the spin epoch (the orbit's epoch, else t = 0). */
	primeMeridian?: Decimal;
}

export type ClimateField = "opticalDepth" | "surfaceTemperature" | "warming" | "greenhouseFactor";

/** The greenhouse solving group: one input. */
export interface ClimateDraft extends Pins<ClimateField> {
	opticalDepth?: Decimal;
	surfaceTemperature?: Quantity<TemperatureUnit>;
	/** Greenhouse warming ΔT, K. */
	warming?: Decimal;
	/** T_s / T_eq. */
	greenhouseFactor?: Decimal;
}

/** One gas of an atmosphere: a known id (GASES) or any name with its molar mass, g/mol. */
export interface GasShare {
	gas: string;
	/** Mole fraction, 0 to 1. */
	fraction: Decimal;
	molarMass?: Decimal;
}

export interface AtmosphereDraft {
	/** Surface pressure; terrestrial bodies only. */
	pressure?: Quantity<PressureUnit>;
	gases?: GasShare[];
	exobaseTemperature?: Quantity<TemperatureUnit>;
}

export interface BeltDraft {
	innerRadius: Quantity<LengthUnit>;
	outerRadius: Quantity<LengthUnit>;
	mass: Quantity<MassUnit>;
	composition: BeltComposition;
	thickness?: Quantity<LengthUnit>;
	inclination?: Decimal;
}

export interface TraitsDraft {
	habitable?: boolean;
	volcanic?: boolean;
	pulsar?: boolean;
	flareStar?: boolean;
	differentiated?: boolean;
}

/** A body's stored fields, without its header or article. */
export interface BodyDraft {
	name: string;
	aliases?: string[];
	class: BodyClass;
	subtype?: BodySubtype;
	/** Null for a system's central body. */
	parent: Uuid | null;
	origin?: FormationOrigin;
	handwave?: boolean;
	/** Composition notes, in words. */
	notes?: string;
	/** What the body looks like, in words. */
	appearance?: string;
	/** The system's age, on its central body only. */
	age?: Quantity<TimeUnit>;
	bulk?: BulkDraft;
	orbit?: OrbitDraft;
	spin?: SpinDraft;
	albedo?: Decimal;
	inertiaFactor?: Decimal;
	/** k₂/Q. */
	tidalResponse?: Decimal;
	magneticField?: Quantity<MagneticFieldUnit>;
	internalHeat?: Quantity<LuminosityUnit>;
	coreMass?: Quantity<MassUnit>;
	/** Bands and storms, in words. */
	features?: string;
	climate?: ClimateDraft;
	oceanCoverage?: Decimal;
	atmosphere?: AtmosphereDraft;
	/** [Fe/H], dex. */
	metallicity?: Decimal;
	variability?: Decimal;
	activityCycle?: { period?: Quantity<TimeUnit>; amplitude?: Decimal };
	coolingAge?: Quantity<TimeUnit>;
	blackHoleSpin?: Decimal;
	accretion?: { rate: Quantity<MassRateUnit>; efficiency?: Decimal };
	material?: MinorMaterial;
	axes?: { a: Quantity<LengthUnit>; b: Quantity<LengthUnit>; c: Quantity<LengthUnit> };
	/** The belt a minor body belongs to. */
	member?: Uuid;
	belt?: BeltDraft;
	traits?: TraitsDraft;
}

/**
 * Where a value comes from: pinned by the user, a stored default, or computed. A value that a
 * model would also give (radius from a mass fit, a star's luminosity) carries the model's value.
 */
export type ValueState = "pinned" | "default" | "derived";

export interface Value {
	/** SI. */
	value: number;
	state: ValueState;
	/** What the model gives, when the value is stored and a model also gives it. */
	model?: number;
}

/** Every number the solver gives, by id; the catalog describes each (catalog.ts). */
export type ValueId =
	// Core.
	| "mass"
	| "totalMass"
	| "radius"
	| "density"
	| "surfaceGravity"
	| "escapeVelocity"
	| "equatorialVelocity"
	| "flattening"
	| "equatorialRadius"
	| "polarRadius"
	| "inertiaFactor"
	| "spinMomentum"
	// Stars and remnants.
	| "luminosity"
	| "temperature"
	| "bolometricMagnitude"
	| "mainSequenceLifetime"
	| "age"
	| "habitableZoneInner"
	| "habitableZoneOuter"
	| "frostLine"
	| "metallicity"
	| "hydrogen"
	| "helium"
	| "metals"
	| "variability"
	| "activityPeriod"
	| "activityAmplitude"
	| "coolingAge"
	| "eventHorizon"
	| "photonSphere"
	| "isco"
	| "blackHoleSpin"
	| "accretionRate"
	| "accretionEfficiency"
	| "magneticField"
	// Giants.
	| "internalHeat"
	| "internalTemperature"
	| "coreMass"
	// Terrestrial bodies.
	| "coreMassFraction"
	| "waterFraction"
	| "albedo"
	| "pressure"
	| "meanMolarMass"
	| "airDensity"
	| "scaleHeight"
	| "exobaseTemperature"
	| "opticalDepth"
	| "surfaceTemperature"
	| "greenhouseWarming"
	| "greenhouseFactor"
	| "boilingPoint"
	| "oceanCoverage"
	| "tidalResponse"
	| "tidalHeating"
	| "tidalFlux"
	// Minor bodies.
	| "axisA"
	| "axisB"
	| "axisC"
	| "volume"
	| "spinLimit"
	| "activityDistance"
	// Orbits.
	| "semiMajorAxis"
	| "period"
	| "eccentricity"
	| "periapsis"
	| "apoapsis"
	| "inclination"
	| "ascendingNode"
	| "periapsisArgument"
	| "meanAnomaly"
	| "orbitalMomentum"
	| "synodicPeriod"
	| "hillRadius"
	| "rocheLimit"
	| "barycenterOffset"
	| "stableSatelliteLimit"
	| "flux"
	| "fluxEarth"
	| "equilibriumTemperature"
	| "decayRate"
	// Rotation.
	| "rotationPeriod"
	| "solarDay"
	| "axialTilt"
	| "tropics"
	| "polarCircles"
	| "synchronousOrbit"
	// Belts and rings.
	| "innerRadius"
	| "outerRadius"
	| "thickness"
	| "surfaceDensity"
	| "innerPeriod"
	| "outerPeriod";

export type LifeStage = "mainSequence" | "giantBranch" | "ended";
export type CompositionLabel = "iron" | "rocky" | "ocean" | "icy";
export type Trait = "tidallyLocked" | "resonance" | "tidallyHeated" | "differentiated" | "ringed" | "liquidWater" | "inHabitableZone" | "habitable" | "volcanic" | "captured" | "pulsar" | "flareStar" | "inflated" | "binaryLike";

export interface GasDerived {
	gas: string;
	label: string;
	fraction: number;
	/** Pa; null without a surface pressure. */
	partialPressure: number | null;
	/** Whether the body holds it for billions of years; null without the temperature or gravity to tell. */
	retained: boolean | null;
}

/** A resonance gap in a belt, from a massive sibling: p orbits of the belt per q of the sibling. */
export interface ResonanceGap {
	sibling: Uuid;
	p: number;
	q: number;
	/** m. */
	distance: number;
}

/** What follows from a body's stored values. Numbers are SI, by id; absent where they can't be computed. */
export interface BodyDerived {
	values: Partial<Record<ValueId, Value>>;
	/** Such as "G2 V", "DA" or "M4.5 III". */
	spectralType: string | null;
	/** Blackbody colour as #rrggbb. */
	color: string | null;
	lifeStage: LifeStage | null;
	compositionLabel: CompositionLabel | null;
	liquidWater: boolean | null;
	gases: GasDerived[];
	/** Sum of the gases' mole fractions. */
	gasTotal: number;
	resonances: ResonanceGap[];
	/** The two rotation periods, s, that fit a prograde solar day longer than the year; else null. */
	rotationChoices: { fast: number; slow: number } | null;
	traits: Trait[];
	/** The display names of periapsis and apoapsis, which follow the parent. */
	apsides: [string, string];
	/** Which way tides move the orbit: a prograde moon inside its parent's synchronous orbit spirals in. */
	decay: "inward" | "outward" | null;
	/** What an ended star becomes. */
	remnantFate: RemnantType | null;
	/** The nearest luminous ancestor, whose light the body gets. */
	light: Uuid | null;
}

export type BodyWarningCode =
	| "parentMissing"
	| "loop"
	| "groupIncomplete"
	| "groupOverdetermined"
	| "noSolution"
	| "heavierThanParent"
	| "insideParent"
	| "outsideHill"
	| "orbitsCross"
	| "impossibleComposition"
	| "moleFractions"
	| "unstable"
	| "insideRoche"
	| "crowded"
	| "binaryLike"
	| "decay"
	| "submoon"
	| "spinLimit"
	| "atmosphereEscapes"
	| "outOfRange"
	| "moonSystemHeavy"
	| "looksCaptured"
	| "wouldBeGiant"
	| "hotGiant"
	| "icyTooHot"
	| "habitableNoWater"
	| "starEnded"
	| "giantBranch"
	| "pinnedFar"
	| "ringRoche"
	| "shouldBeRound";

/** Errors break the model, warnings flag implausible setups, hints suggest. */
export type Severity = "error" | "warning" | "hint";

/** Shown, never stored (docs/astronomy/physics/validation.md). */
export interface BodyWarning {
	code: BodyWarningCode;
	severity: Severity;
	message: string;
	subjects: Uuid[];
	/** The value or input it concerns, such as "periapsis" or "bulk.radius". */
	field?: string;
}

export interface BodyInfo {
	uuid: Uuid;
	/** As stored. */
	given: BodyDraft;
	article: Uuid | null;
	/** The central body of its system, or null when its parents don't lead to one. */
	system: Uuid | null;
	/** Bodies orbiting it, nearest first. */
	children: Uuid[];
	/** 0 for a central body. */
	depth: number;
	derived: BodyDerived;
	warnings: BodyWarning[];
}

export interface AstronomyInfo {
	/** The systems' central bodies, by name. */
	systems: Uuid[];
	/** Every body, depth first through each system, then bodies outside any system. */
	bodies: BodyInfo[];
}

export interface AstronomyPositions {
	system: Uuid;
	t: number;
	/** Positions, m, in the system's frame, x and y in the reference plane. */
	bodies: AstronomyPosition[];
}

export interface AstronomyPosition {
	uuid: Uuid;
	x: number;
	y: number;
	z: number;
	/** The orbit around the parent's position at the instant, in the system's frame, m. */
	orbit: [number, number, number][] | null;
	/** The equatorial axes in the system's frame: x towards the equinox, z along the north pole. */
	axes: [[number, number, number], [number, number, number], [number, number, number]];
	/** The prime meridian's angle east of the equinox, radians, or null when the rotation isn't known. */
	rotation: number | null;
}

/** A body in the sky (docs/astronomy/sky-and-eclipses.md). Angles in degrees. */
export interface SkyBody {
	uuid: Uuid;
	/** Right ascension and declination, in the observer's equatorial frame. */
	ra: number;
	dec: number;
	/** Azimuth from north through east and altitude, from a place; null from the center. */
	azimuth: number | null;
	altitude: number | null;
	/** m. */
	distance: number;
	angularRadius: number;
	/** Of a body lit by another; null for a light. */
	phaseAngle: number | null;
	/** 0 to 1. */
	illuminated: number | null;
	/** From the observer's own light; null without one. */
	elongation: number | null;
}

export type EclipseKind = "solar" | "lunar" | "transit";
export type EclipseType = "partial" | "annular" | "total";

export interface AstronomySky {
	observer: Uuid;
	t: number;
	/** Null when seen from the center. */
	place: { lat: number; lon: number } | null;
	/** Null when the observer can't be placed (no orbit, or no rotation for a place). */
	bodies: SkyBody[] | null;
	/** Eclipses and transits in progress at the instant: from the place when there is one, else anywhere on the observer or its moons. */
	occultations: { kind: EclipseKind; from: Uuid; near: Uuid; far: Uuid; type: EclipseType; coverage: number }[];
}

export interface Eclipse {
	kind: EclipseKind;
	/** The body it is seen from: the planet for a solar eclipse or a transit, the moon for a lunar eclipse. */
	from: Uuid;
	near: Uuid;
	far: Uuid;
	/** Instants, s, fractional: first contact, greatest and last contact, anywhere on `from`. */
	start: number;
	peak: number;
	end: number;
	/** At the peak, from the best place. */
	type: EclipseType;
	/** Share of the far disc covered, 0 to 1. */
	coverage: number;
}

export interface AstronomyEclipses {
	eclipses: Eclipse[];
	/** The search stopped early, having searched up to `until`. */
	truncated: boolean;
	until: number;
}

export interface AstronomyDistance {
	/** m, or null when either position is unknown. */
	now: number | null;
	min: number | null;
	max: number | null;
	/** Synodic period of the two, s, when they share a parent or one orbits the other's parent. */
	synodicPeriod: number | null;
}
