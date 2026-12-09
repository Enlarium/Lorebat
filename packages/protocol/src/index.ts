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

/** A time point as stored (schemas/objects/time-point.schema.json). */
export type TimePoint =
	| { state: "exact"; day: number }
	| { state: "indeterminate"; dir: "past" | "future" }
	| { state: "bounded"; start: TimePointEndpoint; end: TimePointEndpoint }
	| { state: "unknown" };

export type TimePointEndpoint = { state: "exact"; day: number } | { state: "indeterminate"; dir: "past" | "future" };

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
	epochDay: number;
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

/** keepMoments: day numbers stay, labels may change. keepLabels: days move to keep their dates. */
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
	/** Replaces a calendar's fields (docs/format/calendars.md#editing-a-calendar). May ask shrinkRange. */
	"calendar.edit": { calendar: Uuid; value: CalendarDraft; mode: CalendarEditMode; token?: string };
	"calendar.delete": { calendar: Uuid; token?: string };
	/** Sets the timeline's exact days. May ask shrinkRange. */
	"timeline.setSpan": { minDay: number; maxDay: number; token?: string };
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
	 * Body commands and timeline.setHome can change the year or month of calendars that follow
	 * bodies, or the length of the day. For mean calendars that is a calendar edit: without `mode`
	 * such a change is rejected with reason needsMode, and `mode` applies as in calendar.edit.
	 */
	/** A body or system. A system has no parent; every other kind needs one. */
	"body.create": { draft: BodyDraft; mode?: CalendarEditMode; token?: string };
	/** Replaces a body's given values, its parent included. One undo step. */
	"body.edit": { body: Uuid; draft: BodyDraft; mode?: CalendarEditMode; token?: string };
	/** Moves a body under another. Refuses loops, a system under a body and a body without a parent. */
	"body.setParent": { body: Uuid; parent: Uuid; mode?: CalendarEditMode; token?: string };
	/** Deletes a body; refuses one a calendar follows. With bodies orbiting it asks deleteSubtree. */
	"body.delete": { body: Uuid; mode?: CalendarEditMode; token?: string };
	/** Names the timeline's home world, whose solar day is the timeline's day, or clears it (24-hour days). */
	"timeline.setHome": { body: Uuid | null; mode?: CalendarEditMode; token?: string };
	"history.undo": Record<string, never>;
	"history.redo": Record<string, never>;
}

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

/** The spacing of date ticks, chosen by the UI from its zoom. */
export type Granularity =
	| { unit: "day"; step: number }
	| { unit: "week"; step: 1 }
	| { unit: "month"; step: number }
	| { unit: "year"; step: number };

export interface Tick {
	day: number;
	label: string;
	major: boolean;
}

export interface CalendarTicks {
	ticks: Tick[];
	/** The last day before the calendar's range, when the window reaches before it; else null. */
	before: number | null;
	/** The first day after the calendar's range, when the window reaches after it; else null. */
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
	};
}

// ---------------------------------------------------------------------------
// Timeline: docs/design/timeline-system.md#timeline-display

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

/** How one of an event's points is drawn. Days may be the sentinels −2³¹ (past) and 2³¹ − 1 (future). */
export type PointGlyph =
	| { kind: "exact"; day: number }
	/** A shaded range; `mid` is its middle day, or null when an end is indeterminate. */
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

/** Events too close to draw apart, shown as one marker. Identified by the days it covers. */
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
	/** One to four strands. `expanded` lists day ranges [lo, hi] whose clusters were opened. */
	strands: { filter: FilterExpr | null; expanded: [number, number][] }[];
	/** The fewest days apart two markers can be and still be drawn apart. An integer, at least 1. */
	resolution: number;
	/** The smallest group that becomes a cluster. Default 2. */
	minClusterSize?: number;
}

export interface TimelineWindow {
	from: number;
	to: number;
	resolution: number;
	strands: StrandWindow[];
	/** Exact days of the shown events in the window, sorted and unique, for cursor snapping. */
	snaps: number[];
}

export interface TimelineInfo {
	span: { minDay: number; maxDay: number };
	/** How long one day lasts, in milliseconds of physical time: the home world's solar day, or 24 hours. */
	dayLengthMs: number;
	/**
	 * The timeline's calendars in order. `key` changes when `calendar.compiled` would. `body` and
	 * `satellite` are what it follows; `year` and `month` their lengths in days, as calendars use them.
	 */
	calendars: { id: Uuid; name: string; key: string; mean: boolean; body: Uuid | null; satellite: Uuid | null; year: number | null; month: number | null; meanYear: number; meanMonth: number; week: number }[];
	globalFilter: FilterExpr | null;
	globalLabel: string | null;
	strands: { filter: FilterExpr | null; label: string }[];
	cursors: { current: number; inspection: number | null };
	/** The home world: the body whose days the timeline counts. */
	home: Uuid | null;
	locked: boolean;
	snap: boolean;
	/** The earliest and latest real days of any shown event, or null if there are none. */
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
	"entity.get": { args: { ids: Uuid[] }; result: (EntityData | null)[] };
	/** Every system and body, with what follows from them. */
	"astronomy.info": { args: Record<string, never>; result: AstronomyInfo };
	/** Where the bodies of one system are on a day (fractions allowed), for the orrery. */
	"astronomy.positions": { args: { system: Uuid; day: number }; result: AstronomyPositions };
	/** The distance between two bodies on a day, and over `span` days from it. */
	"astronomy.distance": { args: { a: Uuid; b: Uuid; day: number; span?: number }; result: AstronomyDistance };
	/** The other bodies of the observer's system as seen from it on a day: from its centre, or from a place on it (degrees). */
	"astronomy.sky": { args: { observer: Uuid; day: number; lat?: number; lon?: number }; result: AstronomySky };
	/** Eclipses and transits seen from a body and its moons between two days. */
	"astronomy.eclipses": { args: { observer: Uuid; from: number; to: number }; result: AstronomyEclipses };
}

export type QueryName = keyof Queries;

// ---------------------------------------------------------------------------
// Astronomy: docs/design/astronomy.md

export type BodyKind = "system" | "star" | "planet" | "moon" | "minor";
export type MassUnit = "kg" | "earthMass" | "jupiterMass" | "solarMass";
export type LengthUnit = "m" | "km" | "earthRadius" | "jupiterRadius" | "solarRadius" | "au";
export type TimeUnit = "s" | "h" | "earthDay" | "localDay" | "julianYear" | "megayear" | "gigayear";
export type AngularMomentumUnit = "kgm2s";
export type LuminosityUnit = "W" | "solarLuminosity";
export type TemperatureUnit = "K" | "celsius";
export type PressureUnit = "Pa" | "kPa" | "bar" | "atm";
export type MagneticFieldUnit = "gauss" | "tesla";
export type MassRateUnit = "kgPerS" | "solarMassPerYear";
export type QuantityUnit = MassUnit | LengthUnit | TimeUnit | AngularMomentumUnit | LuminosityUnit | TemperatureUnit | PressureUnit | MagneticFieldUnit | MassRateUnit;

/** An exact decimal m × 10^e. */
export interface Decimal {
	m: number;
	e: number;
}

/** An exact decimal in a unit (docs/format/specification.md#quantities). */
export interface Quantity<U extends QuantityUnit = QuantityUnit> extends Decimal {
	unit: U;
}

/** An orbit as given: one of semiMajorAxis and period, at most one of eccentricity and angularMomentum. */
export interface OrbitDraft {
	semiMajorAxis?: Quantity<LengthUnit>;
	period?: Quantity<TimeUnit>;
	eccentricity?: Decimal;
	angularMomentum?: Quantity<AngularMomentumUnit>;
	inclination?: Decimal;
	ascendingNode?: Decimal;
	periapsisArgument?: Decimal;
	meanAnomaly?: Decimal;
	epochDay?: number;
}

/** Rotation as given: one of period, solarDay and angularMomentum. */
export interface SpinDraft {
	period?: Quantity<TimeUnit>;
	/** Mean solar day; the sidereal period follows from it and the orbital period. */
	solarDay?: Quantity<TimeUnit>;
	angularMomentum?: Quantity<AngularMomentumUnit>;
	retrograde?: boolean;
	axialTilt?: Decimal;
	/** Degrees: the true anomaly at the northern summer solstice, where the north pole leans most toward what the body orbits. */
	tiltDirection?: Decimal;
	/** Degrees: the prime meridian's angle east of the equinox at the spin epoch (the orbit's epoch day, else day 0). */
	primeMeridian?: Decimal;
	inertiaFactor?: Decimal;
}

/** A star's bulk composition: at most two of these; the rest follow (docs/design/astronomy.md#stars). */
export interface CompositionDraft {
	/** [Fe/H], dex. */
	metallicity?: Decimal;
	/** Mass fractions X, Y and Z, 0 to 1. */
	hydrogen?: Decimal;
	helium?: Decimal;
	metals?: Decimal;
}

/** One gas of an atmosphere: a known id (GASES) or any name with its molar mass, g/mol. */
export interface GasShare {
	gas: string;
	/** Share of the atmosphere by volume, 0 to 1. */
	fraction: Decimal;
	molarMass?: Decimal;
}

export interface AtmosphereDraft {
	/** Surface pressure. */
	pressure: Quantity<PressureUnit>;
	gases?: GasShare[];
}

/** A body's stored fields, without its header or article. */
export interface BodyDraft {
	name: string;
	aliases?: string[];
	kind: BodyKind;
	parent: Uuid | null;
	mass?: Quantity<MassUnit>;
	radius?: Quantity<LengthUnit>;
	luminosity?: Quantity<LuminosityUnit>;
	temperature?: Quantity<TemperatureUnit>;
	albedo?: Decimal;
	orbit?: OrbitDraft;
	spin?: SpinDraft;
	// Stars.
	composition?: CompositionDraft;
	age?: Quantity<TimeUnit>;
	/** Peak-to-peak half amplitude of the luminosity over the activity cycle, as a fraction (±). */
	luminosityVariance?: Decimal;
	activityCycle?: Quantity<TimeUnit>;
	magneticField?: Quantity<MagneticFieldUnit>;
	uvLuminosity?: Quantity<LuminosityUnit>;
	xrayLuminosity?: Quantity<LuminosityUnit>;
	massLossRate?: Quantity<MassRateUnit>;
	// Planets, moons and minor bodies.
	/** Mass fraction of the iron core, 0 to 1; with mass, it gives the radius of a rocky body. */
	coreMassFraction?: Decimal;
	/** Mean surface temperature, or the greenhouse factor T_surface / T_eq: at most one. */
	surfaceTemperature?: Quantity<TemperatureUnit>;
	greenhouse?: Decimal;
	atmosphere?: AtmosphereDraft;
	/** What the body looks like, in words. */
	appearance?: string;
}

/** Where a derived value comes from: typed by the user, following from other given values, or a model's estimate. */
export type ValueSource = "given" | "derived" | "model";

export interface Sourced {
	value: number;
	source: ValueSource;
}

export interface StarDerived {
	/** Radius, m; luminosity, W; effective temperature, K. */
	radius: Sourced | null;
	luminosity: Sourced | null;
	temperature: Sourced | null;
	/** Such as "F9.2 V"; the class letter alone, and the luminosity class (V, IV, III, II, I or D). */
	spectralType: string | null;
	spectralClass: string | null;
	luminosityClass: string | null;
	/** A name for the star's colour, and its blackbody colour as #rrggbb. */
	colorName: string | null;
	color: string | null;
	bolometricMagnitude: number | null;
	/** s. */
	mainSequenceLifetime: number | null;
	age: number | null;
	remainingLifetime: number | null;
	/** m. */
	frostLine: number | null;
	composition: { metallicity: Sourced; hydrogen: Sourced; helium: Sourced; metals: Sourced } | null;
	/** Convective turnover time, s, and Rossby number P_rot / τ. */
	convectiveTurnover: number | null;
	rossby: number | null;
	/** W. */
	xrayLuminosity: Sourced | null;
	uvLuminosity: Sourced | null;
	/** Mean surface field, T. */
	magneticField: Sourced | null;
	/** kg/s. */
	massLossRate: Sourced | null;
	luminosityVariance: number | null;
	/** s. */
	activityCycle: number | null;
}

export type PlanetClass = "dwarf" | "terrestrial" | "superEarth" | "megaEarth" | "iceWorld" | "miniNeptune" | "iceGiant" | "gasGiant" | "brownDwarf";

export interface PlanetDerived {
	/** m. */
	radius: Sourced | null;
	coreMassFraction: Sourced | null;
	planetClass: PlanetClass | null;
	/** Latitudes, degrees. */
	tropics: number | null;
	polarCircles: number | null;
	/** K. */
	surfaceTemperature: Sourced | null;
	greenhouse: Sourced | null;
	atmosphere: {
		/** Pa. */
		pressure: number;
		/** kg/mol, kg/m³, m; null when a gas's molar mass isn't known or no temperature is. */
		meanMolarMass: number | null;
		density: number | null;
		scaleHeight: number | null;
		/** The shares as given, with their partial pressures, Pa. */
		gases: { gas: string; label: string; fraction: number; partialPressure: number }[];
		/** Sum of the shares. */
		total: number;
	} | null;
	/** Bodies of kind moon orbiting it, nearest first; major ones are massive enough to be round. */
	moons: { uuid: Uuid; name: string; major: boolean }[];
}

/** What follows from a body's given values, in SI units; null where it can't be computed. */
export interface BodyDerived {
	/** Own mass, kg (0 when not given). */
	mass: number;
	/** Own mass plus everything orbiting it, kg. A system's mass. */
	totalMass: number;
	/** The mass this body orbits, kg, and μ = G(M + m). */
	centralMass: number | null;
	mu: number | null;
	semiMajorAxis: number | null;
	/** Sidereal orbital period, s. */
	period: number | null;
	eccentricity: number | null;
	/** Orbital angular momentum, kg·m²/s. */
	orbitalMomentum: number | null;
	periapsis: number | null;
	apoapsis: number | null;
	/** Sidereal rotation period, s, and spin angular momentum. */
	rotationPeriod: number | null;
	spinMomentum: number | null;
	/** Mean solar day, s. */
	solarDay: number | null;
	/** Synodic period seen from the parent, as the parent orbits its own parent, s (a moon's month). */
	synodicPeriod: number | null;
	/** Radius, m, given or modelled. */
	radius: number | null;
	/** Luminosity, W, given or modelled. */
	luminosity: number | null;
	surfaceGravity: number | null;
	escapeVelocity: number | null;
	density: number | null;
	/** Flux from the system's light, W/m², and relative to Earth's. */
	insolation: number | null;
	insolationEarth: number | null;
	equilibriumTemperature: number | null;
	/** Of a luminous body, m. */
	habitableZone: { inner: number; outer: number } | null;
	hillRadius: number | null;
	/** Rigid-body Roche limit of this body around its parent, m. */
	rocheLimit: number | null;
	/** Of a star. */
	star: StarDerived | null;
	/** Of a planet, moon or minor body. */
	planet: PlanetDerived | null;
}

export type BodyWarningCode = "parentMissing" | "loop" | "orbitInvalid" | "momentumTooLarge" | "mutualOrbit" | "unstable" | "insideRoche" | "orbitsCross" | "homeDay" | "overdetermined" | "compositionInvalid" | "atmosphereSum" | "belowAbsoluteZero" | "pastMainSequence";

/** Shown, never stored (docs/design/astronomy.md#derived-values). */
export interface BodyWarning {
	code: BodyWarningCode;
	message: string;
	subjects: Uuid[];
}

export interface BodyInfo {
	uuid: Uuid;
	/** As stored. */
	given: BodyDraft;
	article: Uuid | null;
	/** The system the body belongs to, or null when its parents don't lead to one. */
	system: Uuid | null;
	/** Bodies orbiting it, nearest first. */
	children: Uuid[];
	/** 0 for a system. */
	depth: number;
	derived: BodyDerived;
	warnings: BodyWarning[];
}

export interface AstronomyInfo {
	/** Systems, by name. */
	systems: Uuid[];
	/** Every body, depth first through each system, then bodies outside any system. */
	bodies: BodyInfo[];
	home: Uuid | null;
	/** How long one day of the timeline lasts, ms: the home world's solar day, or 24 hours. */
	dayLengthMs: number;
}

export interface AstronomyPositions {
	system: Uuid;
	day: number;
	/** Positions, m, in the system's frame, x and y in the reference plane. */
	bodies: AstronomyPosition[];
}

export interface AstronomyPosition {
	uuid: Uuid;
	x: number;
	y: number;
	z: number;
	/** The orbit around the parent's position on the day, in the system's frame, m. */
	orbit: [number, number, number][] | null;
	/** The equatorial axes in the system's frame: x towards the equinox, z along the north pole. */
	axes: [[number, number, number], [number, number, number], [number, number, number]];
	/** The prime meridian's angle east of the equinox, radians, or null when the rotation isn't known. */
	rotation: number | null;
}

/** A body in the sky (docs/design/astronomy.md#sky-and-eclipses). Angles in degrees. */
export interface SkyBody {
	uuid: Uuid;
	/** Right ascension and declination, in the observer's equatorial frame. */
	ra: number;
	dec: number;
	/** Azimuth from north through east and altitude, from a place; null from the centre. */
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
	day: number;
	/** Null when seen from the centre. */
	place: { lat: number; lon: number } | null;
	/** Null when the observer can't be placed (no orbit, or no rotation for a place). */
	bodies: SkyBody[] | null;
	/** Eclipses and transits in progress on the day: from the place when there is one, else anywhere on the observer or its moons. */
	occultations: { kind: EclipseKind; from: Uuid; near: Uuid; far: Uuid; type: EclipseType; coverage: number }[];
}

export interface Eclipse {
	kind: EclipseKind;
	/** The body it is seen from: the planet for a solar eclipse or a transit, the moon for a lunar eclipse. */
	from: Uuid;
	near: Uuid;
	far: Uuid;
	/** Days: first contact, greatest and last contact, anywhere on `from`. */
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
