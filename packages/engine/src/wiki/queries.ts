// Wiki queries: docs/app/queries.md#catalog and docs/wiki/search.md.
import type { LinkTarget, Page, PageRef, PageType, Queries, SearchHit, Uuid, ValueTarget } from "@lorebat/protocol";
import type { Store } from "../model/store.js";
import { articleOf, compareTitles, isSubjectType, nameOf, PAGE_TYPES, pageRef, resolveLink, type ArticleEntity, type NamedEntity } from "../model/names.js";
import { linkedUuids, replaceLinks, valueRefs } from "../links/index.js";
import { buildPanel } from "./panel.js";
import { resolveValue, valueTarget } from "./values.js";
import { ArgsError } from "./commands.js";

export function wikiInfo(store: Store): Queries["wiki.info"]["result"] {
	const wiki = store.get(store.roots.wiki)!;
	const project = store.get(store.roots.project)!;
	return {
		projectName: String(project["name"]),
		home: wiki["home"] as Uuid,
		header: (wiki["header"] as Uuid | undefined) ?? null,
		sidebar: (wiki["sidebar"] as Uuid | undefined) ?? null,
		revision: store.revision,
		canUndo: store.canUndo,
		canRedo: store.canRedo,
	};
}

export function articlePage(store: Store, id: Uuid): Page {
	const entity = store.get(id);
	if (!entity) throw new ArgsError(`no entity ${id}`);
	let articleId: Uuid | null;
	let subjectId: Uuid | null;
	if (entity.type === "article") {
		articleId = entity.uuid;
		subjectId = (entity as ArticleEntity).subject ?? null;
		if (subjectId !== null && !store.get(subjectId)) subjectId = null;
	} else if (isSubjectType(entity.type)) {
		subjectId = entity.uuid;
		articleId = articleOf(store, entity);
	} else {
		throw new ArgsError(`a ${entity.type} has no wiki page`);
	}
	const subject = subjectId === null ? undefined : store.get<NamedEntity>(subjectId);
	const art = articleId === null ? undefined : store.get<ArticleEntity>(articleId);
	const ref = pageRef(store, subject ?? art!)!;
	const wiki = store.get(store.roots.wiki)!;

	const chrome = (role: "header" | "sidebar") => {
		const a = wiki[role] as Uuid | undefined;
		return a !== undefined && store.get(a) ? { article: a, body: store.bodies.get(a) ?? "" } : null;
	};
	const header = chrome("header");
	const sidebar = chrome("sidebar");
	const body = articleId === null ? null : (store.bodies.get(articleId) ?? "");

	const links: Record<Uuid, LinkTarget> = {};
	const values: Record<string, ValueTarget> = {};
	for (const text of [body, header?.body, sidebar?.body]) {
		if (!text) continue;
		for (const uuid of linkedUuids(text)) links[uuid] ??= resolveLink(store, uuid);
		for (const ref of valueRefs(text)) values[ref] ??= valueTarget(store, ref);
	}

	return {
		id: ref.id,
		type: ref.type,
		article: articleId,
		subject: subject ? subject.uuid : null,
		title: ref.title,
		aliases: subject ? (subject.aliases ?? []) : (art?.aliases ?? []),
		body,
		panel: subject ? buildPanel(store, subject) : [],
		backlinks: backlinks(store, [articleId, subjectId].filter((x): x is Uuid => x !== null), articleId),
		roles: {
			home: articleId !== null && wiki["home"] === articleId,
			header: articleId !== null && wiki["header"] === articleId,
			sidebar: articleId !== null && wiki["sidebar"] === articleId,
		},
		header,
		sidebar,
		links,
		values,
	};
}

/** Articles whose bodies link to any of `targets`, by title. `self` is left out. */
export function backlinks(store: Store, targets: Uuid[], self: Uuid | null = null): PageRef[] {
	const from = new Set<Uuid>();
	for (const t of targets) for (const a of store.linksTo.get(t) ?? []) if (a !== self) from.add(a);
	return [...from]
		.map((a) => store.get(a))
		.filter((a) => a !== undefined)
		.map((a) => pageRef(store, a)!)
		.sort((a, b) => compareTitles(a.title, b.title));
}

export function articleBacklinks(store: Store, id: Uuid): PageRef[] {
	const e = store.get(id);
	if (!e) throw new ArgsError(`no entity ${id}`);
	const targets = [id];
	if (e.type === "article" && (e as ArticleEntity).subject) targets.push((e as ArticleEntity).subject!);
	const own = articleOf(store, e);
	if (own !== null && own !== id) targets.push(own);
	return backlinks(store, targets, own);
}

/** Every page: generic articles, and every subject entity with or without an article. */
export function listPages(store: Store, types?: PageType[]): PageRef[] {
	const want = new Set(types && types.length > 0 ? types : PAGE_TYPES);
	const out: PageRef[] = [];
	for (const e of store.entities.values()) {
		if (e.type === "article" ? (e as ArticleEntity).subject !== undefined && store.get((e as ArticleEntity).subject!) !== undefined : !isSubjectType(e.type)) continue;
		const ref = pageRef(store, e);
		if (ref && want.has(ref.type)) out.push(ref);
	}
	return out.sort((a, b) => compareTitles(a.title, b.title));
}

export function resolveLinks(store: Store, ids: Uuid[]): Record<Uuid, LinkTarget> {
	const out: Record<Uuid, LinkTarget> = {};
	for (const id of ids) out[id] = resolveLink(store, id);
	return out;
}

// ---------------------------------------------------------------------------
// Search: a plain folded-text scan, rebuilt per revision.

interface Doc {
	ref: PageRef;
	title: Folded;
	aliases: { text: string; folded: Folded }[];
	body: Folded;
}

/** Folded text, with a map from each folded offset back to the original. */
interface Folded {
	text: string;
	original: string;
	at: number[];
}

/** Case- and diacritic-insensitive form. */
export function fold(s: string): Folded {
	let text = "";
	const at: number[] = [];
	let i = 0;
	for (const ch of s) {
		const f = ch.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
		for (let k = 0; k < f.length; k++) at.push(i);
		text += f;
		i += ch.length;
	}
	at.push(s.length);
	return { text, original: s, at };
}

function searchDocs(store: Store): Doc[] {
	const cached = store.cache.get("search");
	if (cached && cached.revision === store.revision) return cached.value as Doc[];
	const docs: Doc[] = [];
	for (const ref of listPages(store)) {
		const e = store.get(ref.id)!;
		const aliases = e.type === "article" ? ((e as ArticleEntity).aliases ?? []) : ((e as NamedEntity).aliases ?? []);
		const raw = ref.article === null ? "" : (store.bodies.get(ref.article) ?? "");
		// Links match as their display names, not as uuids, and values as shown.
		const body = replaceLinks(raw, (l) => (l.field !== null ? (resolveValue(store, l.uuid, l.field) ?? "") : (l.label ?? nameOf(store, l.uuid))));
		docs.push({ ref, title: fold(ref.title), aliases: aliases.map((a) => ({ text: a, folded: fold(a) })), body: fold(body) });
	}
	store.cache.set("search", { revision: store.revision, value: docs });
	return docs;
}

export function search(store: Store, args: Queries["search"]["args"]): SearchHit[] {
	const q = fold(args.text.trim()).text;
	if (q === "") return [];
	const types = args.types && args.types.length > 0 ? new Set(args.types) : null;
	const hits: { hit: SearchHit; rank: number }[] = [];
	for (const doc of searchDocs(store)) {
		if (types && !types.has(doc.ref.type)) continue;
		if (doc.title.text.includes(q)) {
			hits.push({ rank: 0, hit: { page: doc.ref, match: "title" } });
			continue;
		}
		const alias = doc.aliases.find((a) => a.folded.text.includes(q));
		if (alias) {
			hits.push({ rank: 1, hit: { page: doc.ref, match: "alias", detail: alias.text } });
			continue;
		}
		const at = doc.body.text.indexOf(q);
		if (at >= 0) hits.push({ rank: 2, hit: { page: doc.ref, match: "body", detail: excerpt(doc.body, at, q.length) } });
	}
	hits.sort((a, b) => a.rank - b.rank || a.hit.page.title.length - b.hit.page.title.length || compareTitles(a.hit.page.title, b.hit.page.title));
	return hits.slice(0, args.limit ?? 50).map((h) => h.hit);
}

function excerpt(f: Folded, at: number, length: number): string {
	const start = f.at[at]!;
	const end = f.at[at + length]!;
	const from = Math.max(0, start - 40);
	const to = Math.min(f.original.length, end + 40);
	const text = f.original.slice(from, to).replace(/\s+/g, " ").trim();
	return (from > 0 ? "…" : "") + text + (to < f.original.length ? "…" : "");
}


