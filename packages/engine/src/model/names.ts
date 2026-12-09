// Display names and pages: docs/design/wiki.md#links-in-the-rendered-body.
import type { EntityTypeName, LinkTarget, PageRef, PageType, SubjectType, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import type { Store } from "./store.js";

export const SUBJECT_TYPES: readonly SubjectType[] = ["person", "place", "event", "organization", "state", "language", "body"];
export const PAGE_TYPES: readonly PageType[] = [...SUBJECT_TYPES, "article"];

export function isSubjectType(type: string): type is SubjectType {
	return (SUBJECT_TYPES as readonly string[]).includes(type);
}

export interface ArticleEntity extends Entity {
	type: "article";
	title?: string;
	aliases?: string[];
	subject?: Uuid;
}

export interface NamedEntity extends Entity {
	name: string;
	aliases?: string[];
	article?: Uuid;
}

/** The name an entity is shown by. */
export function displayName(store: Store, entity: Entity): string {
	if (entity.type === "article") {
		const a = entity as ArticleEntity;
		if (a.subject !== undefined) {
			const subject = store.get(a.subject);
			return subject && typeof subject["name"] === "string" ? subject["name"] : "(missing subject)";
		}
		return a.title ?? "(untitled)";
	}
	if (entity.type === "relationship") {
		const kind = entity["kind"] === "general" ? String(entity["customKind"]) : String(entity["kind"]);
		const names = ((entity["participants"] as { entity: Uuid }[] | undefined) ?? []).map((p) => nameOf(store, p.entity));
		return `${kind}: ${names.join(" & ")}`;
	}
	if (entity.type === "recurrence") {
		const template = entity["template"] as { name?: string } | undefined;
		if (template?.name) return template.name;
	}
	return typeof entity["name"] === "string" ? entity["name"] : entity.type;
}

/** The display name of a uuid, or a marker when it names nothing. */
export function nameOf(store: Store, uuid: Uuid): string {
	const e = store.get(uuid);
	return e ? displayName(store, e) : "(missing)";
}

/** The article an entity's page shows, if any. */
export function articleOf(store: Store, entity: Entity): Uuid | null {
	if (entity.type === "article") return entity.uuid;
	const id = (entity as NamedEntity).article;
	return id !== undefined && store.get(id)?.type === "article" ? id : null;
}

export function pageRef(store: Store, entity: Entity): PageRef | null {
	if (entity.type === "article") {
		const a = entity as ArticleEntity;
		if (a.subject !== undefined) {
			const subject = store.get(a.subject);
			if (subject && isSubjectType(subject.type)) return pageRef(store, subject);
		}
		return { id: a.uuid, type: "article", article: a.uuid, title: displayName(store, a) };
	}
	if (!isSubjectType(entity.type)) return null;
	return { id: entity.uuid, type: entity.type, article: articleOf(store, entity), title: displayName(store, entity) };
}

export function resolveLink(store: Store, uuid: Uuid): LinkTarget {
	const e = store.get(uuid);
	if (!e) return { kind: "missing" };
	const ref = pageRef(store, e);
	if (ref) return { kind: "page", type: ref.type, name: ref.title, page: ref.id };
	return { kind: "other", type: e.type as EntityTypeName, name: displayName(store, e) };
}

/** Case-insensitive order, then code-point order to break ties. */
export function compareTitles(a: string, b: string): number {
	return a.localeCompare(b, undefined, { sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);
}
