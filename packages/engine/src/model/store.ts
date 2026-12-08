// The project in memory: entities, article bodies, the link index, history and the dirty set.
// One Store per open project; nothing here is module-level state
// (docs/design/engine-boundary.md#multiple-projects).
import type { Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { CURRENT_VERSION } from "../io/version.js";
import { validateEntity } from "../io/schema.js";
import { linkedUuids } from "../links/index.js";

/** The values a transaction replaced, or set: `undefined` means absent. */
interface Snapshot {
	entities: Map<Uuid, Entity | undefined>;
	bodies: Map<Uuid, string | undefined>;
}

interface HistoryEntry {
	before: Snapshot;
	after: Snapshot;
}

export interface CommitSummary {
	revision: number;
	created: Uuid[];
	changed: Uuid[];
	deleted: Uuid[];
}

export class InvalidChange extends Error {
	override name = "InvalidChange";
}

export class Store {
	readonly entities = new Map<Uuid, Entity>();
	/** Article bodies; an empty body is absent. */
	readonly bodies = new Map<Uuid, string>();
	revision = 0;

	/** Entities and bodies changed since they were last handed to a write batch. */
	readonly dirtyEntities = new Set<Uuid>();
	readonly dirtyBodies = new Set<Uuid>();
	/** The path each entity's file has on disk, as far as the engine knows. */
	readonly entityPaths = new Map<Uuid, string>();
	/** Articles whose `.md` file exists on disk. */
	readonly bodyFiles = new Set<Uuid>();

	/** article → the uuids its body links to. */
	readonly linksFrom = new Map<Uuid, Set<Uuid>>();
	/** uuid → the articles whose bodies link to it. */
	readonly linksTo = new Map<Uuid, Set<Uuid>>();

	/** Derived data computed at a revision, such as the search index. Never stored. */
	readonly cache = new Map<string, { revision: number; value: unknown }>();

	private readonly undoStack: HistoryEntry[] = [];
	private readonly redoStack: HistoryEntry[] = [];

	constructor(
		readonly roots: { project: Uuid; wiki: Uuid },
		entities: Iterable<[Entity, string | null]>,
		bodies: Iterable<[Uuid, string]>,
	) {
		for (const [entity, path] of entities) {
			this.entities.set(entity.uuid, entity);
			if (path !== null) this.entityPaths.set(entity.uuid, path);
			else this.dirtyEntities.add(entity.uuid);
		}
		for (const [uuid, body] of bodies) {
			if (body === "") continue;
			this.bodies.set(uuid, body);
			this.bodyFiles.add(uuid);
			this.indexBody(uuid, body);
		}
	}

	get<T extends Entity = Entity>(uuid: Uuid): T | undefined {
		return this.entities.get(uuid) as T | undefined;
	}

	get canUndo(): boolean {
		return this.undoStack.length > 0;
	}

	get canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	*ofType(type: string): Iterable<Entity> {
		for (const e of this.entities.values()) if (e.type === type) yield e;
	}

	begin(): Transaction {
		return new Transaction(this);
	}

	/** Applies a transaction's changes for good: one revision and one undo step. */
	commit(tx: Transaction): CommitSummary {
		for (const uuid of tx.before.entities.keys()) {
			const e = this.entities.get(uuid);
			if (!e) continue;
			const valid = validateEntity(e);
			if (!valid.ok) {
				tx.rollback();
				throw new InvalidChange(`the change would make ${e.type} ${uuid} invalid: it ${valid.message}`);
			}
		}
		const after = this.capture(tx.before);
		this.undoStack.push({ before: tx.before, after });
		this.redoStack.length = 0;
		return this.finish(tx.before, after);
	}

	undo(): CommitSummary | null {
		const entry = this.undoStack.pop();
		if (!entry) return null;
		this.apply(entry.before);
		this.redoStack.push(entry);
		return this.finish(entry.after, entry.before);
	}

	redo(): CommitSummary | null {
		const entry = this.redoStack.pop();
		if (!entry) return null;
		this.apply(entry.after);
		this.undoStack.push(entry);
		return this.finish(entry.before, entry.after);
	}

	// -----------------------------------------------------------------------

	/** Writes a snapshot's values into the store, without history. Used by undo, redo and rollback. */
	apply(s: Snapshot): void {
		for (const [uuid, e] of s.entities) {
			if (e) this.entities.set(uuid, e);
			else this.entities.delete(uuid);
		}
		for (const [uuid, b] of s.bodies) this.setBodyRaw(uuid, b);
	}

	setBodyRaw(uuid: Uuid, body: string | undefined): void {
		if (body === undefined || body === "") this.bodies.delete(uuid);
		else this.bodies.set(uuid, body);
		this.indexBody(uuid, body ?? "");
	}

	/** The current values of every key in `like`. */
	private capture(like: Snapshot): Snapshot {
		const s: Snapshot = { entities: new Map(), bodies: new Map() };
		for (const uuid of like.entities.keys()) s.entities.set(uuid, this.entities.get(uuid));
		for (const uuid of like.bodies.keys()) s.bodies.set(uuid, this.bodies.get(uuid));
		return s;
	}

	/** Bumps the revision and marks dirty, going from `from` to `to`. */
	private finish(from: Snapshot, to: Snapshot): CommitSummary {
		this.revision++;
		const created: Uuid[] = [];
		const changed: Uuid[] = [];
		const deleted: Uuid[] = [];
		for (const [uuid, now] of to.entities) {
			const was = from.entities.get(uuid);
			if (was === now) continue;
			this.dirtyEntities.add(uuid);
			if (!was) created.push(uuid);
			else if (!now) deleted.push(uuid);
			else changed.push(uuid);
		}
		for (const [uuid, now] of to.bodies) {
			if (from.bodies.get(uuid) === now) continue;
			this.dirtyBodies.add(uuid);
			if (!to.entities.has(uuid) && !changed.includes(uuid)) changed.push(uuid);
		}
		return { revision: this.revision, created, changed, deleted };
	}

	private indexBody(article: Uuid, body: string): void {
		for (const target of this.linksFrom.get(article) ?? []) {
			const from = this.linksTo.get(target);
			from?.delete(article);
			if (from?.size === 0) this.linksTo.delete(target);
		}
		const targets = body === "" ? new Set<Uuid>() : linkedUuids(body);
		if (targets.size === 0) this.linksFrom.delete(article);
		else this.linksFrom.set(article, targets);
		for (const target of targets) {
			let from = this.linksTo.get(target);
			if (!from) this.linksTo.set(target, (from = new Set()));
			from.add(article);
		}
	}
}

/** One command's changes, applied to the store as they are made and recorded for undo. */
export class Transaction {
	readonly before: Snapshot = { entities: new Map(), bodies: new Map() };

	constructor(private readonly store: Store) {}

	get<T extends Entity = Entity>(uuid: Uuid): T | undefined {
		return this.store.get<T>(uuid);
	}

	/** Adds or replaces an entity, written at the current version. */
	put(entity: Entity): void {
		this.remember(entity.uuid);
		this.store.entities.set(entity.uuid, { ...entity, version: { ...CURRENT_VERSION } });
	}

	/** Replaces an entity with a changed copy. */
	update<T extends Entity>(uuid: Uuid, edit: (copy: T) => void): T {
		const current = this.store.get<T>(uuid);
		if (!current) throw new InvalidChange(`no entity ${uuid}`);
		const copy = structuredClone(current);
		edit(copy);
		this.put(copy);
		return copy;
	}

	remove(uuid: Uuid): void {
		this.remember(uuid);
		this.store.entities.delete(uuid);
	}

	setBody(article: Uuid, body: string): void {
		if (!this.before.bodies.has(article)) this.before.bodies.set(article, this.store.bodies.get(article));
		this.store.setBodyRaw(article, body);
	}

	rollback(): void {
		this.store.apply(this.before);
	}

	private remember(uuid: Uuid): void {
		if (!this.before.entities.has(uuid)) this.before.entities.set(uuid, this.store.entities.get(uuid));
	}
}
