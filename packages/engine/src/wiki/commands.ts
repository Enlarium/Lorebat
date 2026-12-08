// Wiki commands: docs/design/wiki.md#editing and docs/design/engine-boundary.md#commands.
//
// A command reads its arguments, checks them, and either changes the project through a
// transaction, asks for a confirmation, or refuses. It never touches the store directly.
import type { Commands, Prompt, PromptKind, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import type { Store, Transaction } from "../model/store.js";
import { isSubjectType, nameOf, type ArticleEntity, type NamedEntity } from "../model/names.js";
import { CURRENT_VERSION } from "../io/version.js";

export type Outcome =
	| { kind: "done"; created?: Uuid[] }
	| { kind: "confirm"; prompt: Prompt }
	| { kind: "reject"; reason: string; explanation: string; subjects: Uuid[] };

export interface CommandContext {
	store: Store;
	tx: Transaction;
	/** Whether the user has confirmed a prompt of this kind for this command. */
	confirmed(kind: PromptKind): boolean;
	newUuid(): Uuid;
}

type Handler<N extends keyof Commands> = (ctx: CommandContext, args: Commands[N]) => Outcome;

export class ArgsError extends Error {
	override name = "ArgsError";
}

const done: Outcome = { kind: "done" };

function reject(reason: string, explanation: string, subjects: Uuid[] = []): Outcome {
	return { kind: "reject", reason, explanation, subjects };
}

function confirm(kind: PromptKind, subjects: Uuid[], message: string): Outcome {
	return { kind: "confirm", prompt: { kind, subjects, message } };
}

// ---------------------------------------------------------------------------
// Argument checks

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function uuidArg(v: unknown, name: string): Uuid {
	if (typeof v !== "string" || !UUID.test(v)) throw new ArgsError(`${name} must be a lowercase uuid`);
	return v;
}

function stringArg(v: unknown, name: string): string {
	if (typeof v !== "string") throw new ArgsError(`${name} must be a string`);
	return v;
}

function article(ctx: CommandContext, id: unknown): ArticleEntity {
	const uuid = uuidArg(id, "article");
	const e = ctx.store.get(uuid);
	if (!e || e.type !== "article") throw new ArgsError(`${uuid} is not an article`);
	return e as ArticleEntity;
}

/** Trims, drops empty entries and duplicates, keeping the first of each. */
function cleanNames(names: readonly string[], exclude: readonly string[] = []): string[] {
	const out: string[] = [];
	for (const raw of names) {
		const n = raw.trim();
		if (n !== "" && !out.includes(n) && !exclude.includes(n)) out.push(n);
	}
	return out;
}

/** Sets or omits an optional array field, as canonical form wants. */
function setList(e: Record<string, unknown>, key: string, list: string[]): void {
	if (list.length > 0) e[key] = list;
	else delete e[key];
}

/** The format's body rules: LF line endings and one trailing LF; blank means empty. */
export function normalizeBody(body: string): string {
	const lf = body.replace(/\r\n?/g, "\n");
	if (lf.trim() === "") return "";
	return lf.replace(/\n*$/, "\n");
}

// ---------------------------------------------------------------------------
// Handlers

const create: Handler<"article.create"> = (ctx, args) => {
	const uuid = ctx.newUuid();
	const body = normalizeBody(args.body === undefined ? "" : stringArg(args.body, "body"));
	if (args.subject !== undefined && args.title !== undefined) throw new ArgsError("give a title or a subject, not both");
	if (args.subject !== undefined) {
		const subjectId = uuidArg(args.subject, "subject");
		const subject = ctx.store.get<NamedEntity>(subjectId);
		if (!subject || !isSubjectType(subject.type)) throw new ArgsError(`${subjectId} can't have an article`);
		if (subject.article !== undefined && ctx.store.get(subject.article)) {
			return reject("hasArticle", `${subject.name} already has an article.`, [subjectId, subject.article]);
		}
		ctx.tx.put(newArticle(uuid, { subject: subjectId }));
		ctx.tx.update<NamedEntity>(subjectId, (s) => (s.article = uuid));
	} else {
		const title = stringArg(args.title, "title").trim();
		if (title === "") throw new ArgsError("a generic article needs a title");
		ctx.tx.put(newArticle(uuid, { title }));
	}
	if (body !== "") ctx.tx.setBody(uuid, body);
	return { kind: "done", created: [uuid] };
};

export function newArticle(uuid: Uuid, fields: { title?: string; subject?: Uuid }): Entity {
	return { uuid, type: "article", version: { ...CURRENT_VERSION }, ...fields };
}

const setBody: Handler<"article.setBody"> = (ctx, args) => {
	const a = article(ctx, args.article);
	const body = normalizeBody(stringArg(args.body, "body"));
	if ((ctx.store.bodies.get(a.uuid) ?? "") === body) return done;
	ctx.tx.setBody(a.uuid, body);
	return done;
};

const setTitle: Handler<"article.setTitle"> = (ctx, args) => {
	const a = article(ctx, args.article);
	const title = stringArg(args.title, "title").trim();
	if (title === "") return reject("emptyTitle", "A title can't be empty.", [a.uuid]);
	if (a.subject !== undefined) {
		ctx.tx.update<NamedEntity>(a.subject, (s) => {
			s.name = title;
			setList(s, "aliases", cleanNames(s.aliases ?? [], [title]));
		});
	} else {
		ctx.tx.update<ArticleEntity>(a.uuid, (x) => {
			x.title = title;
			setList(x, "aliases", cleanNames(x.aliases ?? [], [title]));
		});
	}
	return done;
};

const setAliases: Handler<"article.setAliases"> = (ctx, args) => {
	const a = article(ctx, args.article);
	if (!Array.isArray(args.aliases)) throw new ArgsError("aliases must be an array");
	const raw = args.aliases.map((x, i) => stringArg(x, `aliases[${i}]`));
	if (a.subject !== undefined) {
		ctx.tx.update<NamedEntity>(a.subject, (s) => setList(s, "aliases", cleanNames(raw, [s.name])));
	} else {
		ctx.tx.update<ArticleEntity>(a.uuid, (x) => setList(x, "aliases", cleanNames(raw, [x.title ?? ""])));
	}
	return done;
};

const setSubject: Handler<"article.setSubject"> = (ctx, args) => {
	const a = article(ctx, args.article);
	if (args.subject === null) {
		// Detach: the article becomes generic, named after its old subject.
		if (a.subject === undefined) return done;
		const subject = ctx.store.get<NamedEntity>(a.subject);
		ctx.tx.update<ArticleEntity>(a.uuid, (x) => {
			delete x.subject;
			x.title = subject?.name ?? "Untitled";
			setList(x, "aliases", cleanNames(subject?.aliases ?? [], [x.title]));
		});
		if (subject?.article === a.uuid) ctx.tx.update<NamedEntity>(subject.uuid, (s) => delete s.article);
		return done;
	}
	// Attach.
	const subjectId = uuidArg(args.subject, "subject");
	const subject = ctx.store.get<NamedEntity>(subjectId);
	if (!subject || !isSubjectType(subject.type)) throw new ArgsError(`${subjectId} can't be an article's subject`);
	if (a.subject === subjectId) return done;
	if (a.subject !== undefined) return reject("hasSubject", "Detach the article's current subject first.", [a.uuid, a.subject]);
	if (subject.article !== undefined && ctx.store.get(subject.article)) {
		return reject("hasArticle", `${subject.name} already has an article.`, [subjectId, subject.article]);
	}
	// A generic article can be a participant; an article with a subject can't.
	const uses = participations(ctx.store, a.uuid);
	if (uses.length > 0) {
		return reject(
			"isParticipant",
			`This article takes part in ${uses.length} event(s) or relationship(s). Remove it from them first, since an article with a subject can't be a participant.`,
			[a.uuid, ...uses],
		);
	}
	const names = cleanNames([a.title ?? "", ...(a.aliases ?? [])]);
	ctx.tx.update<ArticleEntity>(a.uuid, (x) => {
		delete x.title;
		delete x.aliases;
		x.subject = subjectId;
	});
	ctx.tx.update<NamedEntity>(subjectId, (s) => {
		s.article = a.uuid;
		if (args.keepNames) setList(s, "aliases", cleanNames([...(s.aliases ?? []), ...names], [s.name]));
	});
	return done;
};

const remove: Handler<"article.delete"> = (ctx, args) => {
	const a = article(ctx, args.article);
	const wiki = ctx.store.get(ctx.store.roots.wiki)!;
	if (wiki["home"] === a.uuid) {
		return reject("isHome", "This article is the wiki's home page. Make another article home before deleting it.", [a.uuid]);
	}
	const roles = (["header", "sidebar"] as const).filter((r) => wiki[r] === a.uuid);
	if (roles.length > 0 && !ctx.confirmed("clearWikiRole")) {
		return confirm("clearWikiRole", [a.uuid], `This article is the wiki's ${roles.join(" and ")}. Deleting it removes it from every page.`);
	}
	const uses = a.subject === undefined ? participations(ctx.store, a.uuid) : [];
	if (uses.length > 0 && !ctx.confirmed("removeParticipant")) {
		const names = uses.map((u) => nameOf(ctx.store, u)).join(", ");
		return confirm("removeParticipant", uses, `This article is a participant in: ${names}. Deleting it removes it from them.`);
	}
	for (const use of uses) {
		const e = ctx.store.get(use)!;
		const left = (e["participants"] as { entity: Uuid }[]).filter((p) => p.entity !== a.uuid);
		if (e.type === "relationship" && left.length < 2) {
			return reject(
				"relationshipTooSmall",
				`Deleting this article would leave "${nameOf(ctx.store, use)}" with fewer than two participants. Change that relationship first.`,
				[a.uuid, use],
			);
		}
	}
	for (const use of uses) {
		ctx.tx.update<Entity>(use, (e) => {
			e["participants"] = (e["participants"] as { entity: Uuid }[]).filter((p) => p.entity !== a.uuid);
		});
	}
	if (roles.length > 0) ctx.tx.update(wiki.uuid, (w) => roles.forEach((r) => delete w[r]));
	if (a.subject !== undefined) {
		const subject = ctx.store.get<NamedEntity>(a.subject);
		if (subject?.article === a.uuid) ctx.tx.update<NamedEntity>(subject.uuid, (s) => delete s.article);
	}
	ctx.tx.setBody(a.uuid, "");
	ctx.tx.remove(a.uuid);
	return done;
};

function setRole(role: "home" | "header" | "sidebar"): (ctx: CommandContext, args: { article: Uuid | null }) => Outcome {
	return (ctx, args) => {
		const id = args.article === null ? null : article(ctx, args.article).uuid;
		if (id === null && role === "home") throw new ArgsError("the wiki always has a home");
		const wiki = ctx.store.get(ctx.store.roots.wiki)!;
		if ((wiki[role] ?? null) === id) return done;
		ctx.tx.update(wiki.uuid, (w) => {
			if (id === null) delete w[role];
			else w[role] = id;
		});
		return done;
	};
}

/** Events and relationships that have `uuid` as a participant. */
export function participations(store: Store, uuid: Uuid): Uuid[] {
	const out: Uuid[] = [];
	for (const e of store.entities.values()) {
		if (e.type !== "event" && e.type !== "relationship") continue;
		const ps = e["participants"] as { entity: Uuid }[] | undefined;
		if (ps?.some((p) => p.entity === uuid)) out.push(e.uuid);
	}
	return out;
}

export const wikiCommands: { [N in Exclude<keyof Commands, "history.undo" | "history.redo">]: Handler<N> } = {
	"article.create": create,
	"article.setBody": setBody,
	"article.setTitle": setTitle,
	"article.setAliases": setAliases,
	"article.setSubject": setSubject,
	"article.delete": remove,
	"wiki.setHome": setRole("home"),
	"wiki.setHeader": setRole("header"),
	"wiki.setSidebar": setRole("sidebar"),
};
