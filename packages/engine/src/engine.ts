// The engine's message handling: docs/app/protocol.md.
//
// Pure of the worker: `handle` takes a request and returns its response, and pushes and
// notices go through `post`. worker.ts wires it to `self`; tests call it directly.
import type { CommandResult, EngineError, EngineMessage, LoadSummary, ProjectFile, PromptKind, Queries, QueryName, Request, Response, Uuid, WriteBatch } from "@lorebat/protocol";
import { loadProject, type Entity } from "./io/load.js";
import { pathFor, articleBodyPath, type EntityType } from "./io/layout.js";
import { serializeEntity } from "./io/canonical.js";
import { encodeUtf8 } from "./io/decode.js";
import { newProjectEntities } from "./io/create.js";
import { Store, InvalidChange, type CommitSummary } from "./model/store.js";
import { ArgsError, wikiCommands, type Outcome } from "./wiki/commands.js";
import { timelineCommands } from "./timeline/commands.js";
import { peopleCommands } from "./people/commands.js";
import { bodyCommands } from "./bodies/commands.js";
import { astronomyDistance, astronomyEclipses, astronomyInfo, astronomyPositions, astronomySky } from "./queries/astronomy.js";
import { calendarCompiled, calendarPreview, calendarTicks } from "./queries/calendar.js";

const COMMANDS = { ...wikiCommands, ...timelineCommands, ...bodyCommands, ...peopleCommands };
import { familyTreeAt } from "./queries/family-tree.js";
import { timelineInfo, timelineWindow } from "./queries/timeline.js";
import { articleBacklinks, articlePage, listPages, resolveLinks, search, wikiInfo } from "./wiki/queries.js";
import { valueCatalog, valueTarget } from "./wiki/values.js";

type Post = (message: EngineMessage, transfer?: Transferable[]) => void;

class EngineFailure extends Error {
	constructor(readonly error: EngineError) {
		super(error.message);
	}
}

interface BatchEntry {
	uuid: Uuid;
	kind: "entity" | "body";
	path: string;
	op: "write" | "delete";
}

export class Engine {
	private store: Store | null = null;
	private opening: ProjectFile[] | null = null;
	private used = false;
	private subs = new Map<number, { name: QueryName; args: unknown; last: string }>();
	private nextSub = 1;
	private tokens = new Map<string, { revision: number; command: string; kinds: PromptKind[] }>();
	private nextToken = 1;
	private batches = new Map<number, BatchEntry[]>();
	private nextBatch = 1;

	constructor(
		private readonly post: Post,
		private readonly newUuid: () => Uuid = () => crypto.randomUUID(),
	) {}

	handle(req: Request): Response {
		try {
			return { id: req.id, ok: true, result: this.dispatch(req) };
		} catch (e) {
			return { id: req.id, ok: false, error: toError(e) };
		}
	}

	private dispatch(req: Request): unknown {
		switch (req.kind) {
			case "lifecycle":
				return this.lifecycle(req.name, req.args as Record<string, unknown>);
			case "command":
				return this.command(req.name, req.args as Record<string, unknown>);
			case "query":
				return this.query(req.name, req.args);
			case "subscribe": {
				const sub = this.nextSub++;
				const result = this.query(req.name, req.args);
				this.subs.set(sub, { name: req.name, args: req.args, last: JSON.stringify(result) });
				return { sub, revision: this.open().revision, result };
			}
			case "resubscribe": {
				const s = this.subs.get(req.sub);
				if (!s) fail("invalidArgs", `no subscription ${req.sub}`);
				const result = this.query(s.name, req.args);
				Object.assign(s, { args: req.args, last: JSON.stringify(result) });
				return { sub: req.sub, revision: this.open().revision, result };
			}
			case "unsubscribe":
				this.subs.delete(req.sub);
				return null;
		}
	}

	// -----------------------------------------------------------------------
	// Lifecycle

	private lifecycle(name: string, args: Record<string, unknown>): unknown {
		switch (name) {
			case "project.open.begin":
				if (this.used) fail("invalidArgs", "this engine has already opened a project");
				this.used = true;
				this.opening = [];
				return null;
			case "project.open.files":
				if (!this.opening) fail("notOpen", "no open sequence in progress");
				this.opening.push(...(args["files"] as ProjectFile[]));
				return null;
			case "project.open.end":
				return this.finishOpen();
			case "project.create": {
				if (this.used) fail("invalidArgs", "this engine has already opened a project");
				this.used = true;
				const entities = newProjectEntities(String(args["name"] || "Untitled"), this.newUuid);
				const project = entities.find((e) => e.type === "project")!;
				this.store = new Store(
					{ project: project.uuid, wiki: project["wiki"] as Uuid },
					entities.map((e) => [e, null] as [Entity, null]),
					[],
				);
				return this.summary([]);
			}
			case "project.close":
				this.store = null;
				this.subs.clear();
				return null;
			case "save.batch":
				return this.takeBatch();
			case "save.written":
				this.written(args["batch"] as number, args["failed"] as string[]);
				return null;
			default:
				return fail("invalidArgs", `unknown request ${name}`);
		}
	}

	private finishOpen(): LoadSummary {
		const files = this.opening;
		this.opening = null;
		if (!files) fail("notOpen", "no open sequence in progress");
		const loaded = loadProject(files);
		if (!loaded.ok) {
			if (loaded.kind === "notAProject") fail("notAProject", loaded.message);
			const version = loaded.problems.find((p) => p.code === "version");
			fail(version ? "unsupportedVersion" : "invalidProject", loaded.problems.map((p) => p.message).join("\n"), loaded.problems);
		}
		const project = [...loaded.entities.values()].find((l) => l.entity.type === "project")!.entity;
		this.store = new Store(
			{ project: project.uuid, wiki: project["wiki"] as Uuid },
			[...loaded.entities.values()].map((l) => [l.entity, l.path] as [Entity, string]),
			loaded.bodies,
		);
		return this.summary(loaded.misplaced.map((m) => `${m.path} ${m.reason}`));
	}

	private summary(misplaced: string[]): LoadSummary {
		const store = this.open();
		const counts: LoadSummary["counts"] = {};
		for (const e of store.entities.values()) counts[e.type] = (counts[e.type] ?? 0) + 1;
		return { projectName: String(store.get(store.roots.project)!["name"]), counts, misplaced };
	}

	private takeBatch(): WriteBatch {
		const store = this.open();
		const entries: BatchEntry[] = [];
		const writes: ProjectFile[] = [];
		const deletes: string[] = [];
		for (const uuid of store.dirtyEntities) {
			const e = store.get(uuid);
			const old = store.entityPaths.get(uuid);
			if (e) {
				const path = pathFor(e.type as EntityType, uuid);
				writes.push({ path, bytes: serializeEntity(e) });
				entries.push({ uuid, kind: "entity", path, op: "write" });
				// A misplaced file is moved to its canonical path.
				if (old !== undefined && old !== path) {
					deletes.push(old);
					entries.push({ uuid, kind: "entity", path: old, op: "delete" });
				}
			} else if (old !== undefined) {
				deletes.push(old);
				entries.push({ uuid, kind: "entity", path: old, op: "delete" });
			}
		}
		for (const uuid of store.dirtyBodies) {
			const body = store.bodies.get(uuid);
			const path = articleBodyPath(uuid);
			if (body !== undefined && store.get(uuid)) {
				writes.push({ path, bytes: encodeUtf8(body) });
				entries.push({ uuid, kind: "body", path, op: "write" });
			} else if (store.bodyFiles.has(uuid)) {
				deletes.push(path);
				entries.push({ uuid, kind: "body", path, op: "delete" });
			}
		}
		store.dirtyEntities.clear();
		store.dirtyBodies.clear();
		const batch = this.nextBatch++;
		this.batches.set(batch, entries);
		return { batch, writes, deletes };
	}

	private written(batch: number, failed: string[]): void {
		const store = this.open();
		const entries = this.batches.get(batch);
		if (!entries) fail("invalidArgs", `no batch ${batch}`);
		this.batches.delete(batch);
		const bad = new Set(failed);
		for (const en of entries) {
			if (bad.has(en.path)) {
				(en.kind === "entity" ? store.dirtyEntities : store.dirtyBodies).add(en.uuid);
				continue;
			}
			if (en.kind === "entity") {
				if (en.op === "write") store.entityPaths.set(en.uuid, en.path);
				else if (store.entityPaths.get(en.uuid) === en.path) store.entityPaths.delete(en.uuid);
			} else if (en.op === "write") store.bodyFiles.add(en.uuid);
			else store.bodyFiles.delete(en.uuid);
		}
		if (bad.size > 0) this.post({ notice: "dirty", revision: store.revision });
	}

	// -----------------------------------------------------------------------
	// Commands

	private command(name: string, args: Record<string, unknown>): CommandResult {
		const store = this.open();
		if (name === "history.undo" || name === "history.redo") {
			const summary = name === "history.undo" ? store.undo() : store.redo();
			if (!summary) return { status: "rejected", reason: "nothingToDo", explanation: `Nothing to ${name.slice(8)}.`, subjects: [] };
			return this.committed(summary);
		}
		const handler = (COMMANDS as Record<string, (ctx: unknown, args: unknown) => Outcome>)[name];
		if (!handler) fail("invalidArgs", `unknown command ${name}`);

		let confirmed: PromptKind[] = [];
		if (typeof args["token"] === "string") {
			const t = this.tokens.get(args["token"]);
			if (!t || t.revision !== store.revision || t.command !== name) fail("staleToken", "The project changed since this was asked. Try again.");
			confirmed = t.kinds;
		}
		const tx = store.begin();
		let outcome: Outcome;
		try {
			outcome = handler({ store, tx, confirmed: (k: PromptKind) => confirmed.includes(k), newUuid: this.newUuid }, args);
		} catch (e) {
			tx.rollback();
			throw e;
		}
		if (outcome.kind !== "done") {
			tx.rollback();
			if (outcome.kind === "reject") return { status: "rejected", reason: outcome.reason, explanation: outcome.explanation, subjects: outcome.subjects };
			const token = `${store.revision}.${this.nextToken++}`;
			this.tokens.set(token, { revision: store.revision, command: name, kinds: [...confirmed, outcome.prompt.kind] });
			return { status: "needsConfirmation", token, prompt: outcome.prompt };
		}
		if (tx.before.entities.size === 0 && tx.before.bodies.size === 0) {
			return { status: "committed", revision: store.revision, created: [], changed: [], deleted: [], warnings: [] };
		}
		const summary = store.commit(tx);
		const result = this.committed(summary);
		if (outcome.created) result.created = outcome.created;
		return result;
	}

	private committed(summary: CommitSummary): CommandResult & { status: "committed" } {
		const store = this.open();
		this.tokens.clear();
		this.post({ notice: "dirty", revision: store.revision });
		this.pushSubscriptions();
		return { status: "committed", ...summary, warnings: [] };
	}

	private pushSubscriptions(): void {
		const store = this.open();
		for (const [sub, s] of this.subs) {
			let result: unknown;
			try {
				result = this.query(s.name, s.args);
			} catch (e) {
				result = { error: toError(e) };
			}
			const json = JSON.stringify(result);
			if (json === s.last) continue;
			s.last = json;
			this.post({ sub, revision: store.revision, result });
		}
	}

	// -----------------------------------------------------------------------
	// Queries

	private query(name: QueryName, rawArgs: unknown): unknown {
		const store = this.open();
		const args = (rawArgs ?? {}) as Record<string, unknown>;
		switch (name) {
			case "wiki.info":
				return wikiInfo(store);
			case "article.page":
				return articlePage(store, args["id"] as Uuid);
			case "article.backlinks":
				return articleBacklinks(store, args["id"] as Uuid);
			case "article.list":
				return listPages(store, args["types"] as Queries["article.list"]["args"]["types"]);
			case "search":
				if (typeof args["text"] !== "string") fail("invalidArgs", "search needs text");
				return search(store, args as Queries["search"]["args"]);
			case "links.resolve":
				return resolveLinks(store, (args["ids"] as Uuid[] | undefined) ?? []);
			case "timeline.info":
				return timelineInfo(store);
			case "timeline.window":
				return timelineWindow(store, args);
			case "calendar.ticks":
				return calendarTicks(store, args);
			case "calendar.compiled":
				return calendarCompiled(store, args);
			case "calendar.preview":
				return calendarPreview(store, args);
			case "astronomy.info":
				return astronomyInfo(store);
			case "astronomy.positions":
				return astronomyPositions(store, args);
			case "astronomy.distance":
				return astronomyDistance(store, args);
			case "astronomy.sky":
				return astronomySky(store, args);
			case "astronomy.eclipses":
				return astronomyEclipses(store, args);
			case "familyTree.at":
				return familyTreeAt(store, args);
			case "values.resolve":
				return Object.fromEntries(((args["refs"] as string[] | undefined) ?? []).map((ref) => [ref, valueTarget(store, ref)]));
			case "values.catalog":
				return valueCatalog(store);
			case "entity.get":
				return ((args["ids"] as Uuid[] | undefined) ?? []).map((id) => store.get(id) ?? null);
			default:
				return fail("invalidArgs", `unknown query ${String(name)}`);
		}
	}

	private open(): Store {
		if (!this.store) fail("notOpen", "no project is open");
		return this.store;
	}
}

function fail(code: EngineError["code"], message: string, data?: unknown): never {
	throw new EngineFailure(data === undefined ? { code, message } : { code, message, data });
}

function toError(e: unknown): EngineError {
	if (e instanceof EngineFailure) return e.error;
	if (e instanceof ArgsError) return { code: "invalidArgs", message: e.message };
	if (e instanceof InvalidChange) return { code: "internal", message: e.message };
	return { code: "internal", message: e instanceof Error ? e.message : String(e) };
}
