import { beforeEach, describe, expect, it } from "vitest";
import type { CommandResult, Commands, LoadSummary, Page, Queries, Request, Response, SearchHit, WriteBatch } from "@lorebat/protocol";
import { Engine, loadProject } from "../src/index.js";
import { readFixture, text, uuid } from "./helpers.js";

const HOME = uuid(20);
const ADA_ARTICLE = uuid(21);
const ADA = uuid(30);
const VALE = uuid(80);
const OTHER_PLACE = uuid(81);

type Req = Request extends infer R ? (R extends unknown ? Omit<R, "id"> : never) : never;

class Harness {
	posts: unknown[] = [];
	private id = 1;
	private n = 1000;
	engine = new Engine(
		(m) => this.posts.push(m),
		() => uuid(this.n++),
	);

	send(req: Req): Response {
		return this.engine.handle({ ...req, id: this.id++ } as Request);
	}
	ok<T>(req: Req): T {
		const r = this.send(req);
		if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
		return r.result as T;
	}
	open(files = readFixture("minimal")): LoadSummary {
		this.ok({ kind: "lifecycle", name: "project.open.begin", args: {} });
		this.ok({ kind: "lifecycle", name: "project.open.files", args: { files } });
		return this.ok({ kind: "lifecycle", name: "project.open.end", args: {} });
	}
	cmd<N extends keyof Commands>(name: N, args: Commands[N]): CommandResult {
		return this.ok({ kind: "command", name, args });
	}
	q<N extends keyof Queries>(name: N, args: Queries[N]["args"]): Queries[N]["result"] {
		return this.ok({ kind: "query", name, args });
	}
	page(id: string): Page {
		return this.q("article.page", { id });
	}
	batch(): WriteBatch {
		return this.ok({ kind: "lifecycle", name: "save.batch", args: {} });
	}
}

let h: Harness;
beforeEach(() => {
	h = new Harness();
	h.open();
});

describe("pages", () => {
	it("shows an article with a subject under its subject's name", () => {
		const p = h.page(ADA_ARTICLE);
		expect(p.id).toBe(ADA);
		expect(p.title).toBe("Ada");
		expect(p.aliases).toEqual(["Ada the Elder"]);
		expect(p.body).toContain("Ada of");
		expect(p.links[VALE]).toEqual({ kind: "page", type: "place", name: expect.any(String), page: VALE });
		expect(p.panel.map((s) => s.heading)).toContain("Life");
	});

	it("gives a virtual page to an entity without an article", () => {
		const p = h.page(VALE);
		expect(p.article).toBeNull();
		expect(p.body).toBeNull();
		expect(p.backlinks.map((b) => b.id)).toEqual([ADA]);
	});

	it("lists every page", () => {
		const ids = h.q("article.list", {}).map((r) => r.id);
		expect(ids).toContain(HOME);
		expect(ids).toContain(ADA);
		expect(ids).not.toContain(ADA_ARTICLE);
	});
});

describe("commands", () => {
	it("creates a generic article and edits its body with a link", () => {
		const r = h.cmd("article.create", { title: "Swords" });
		expect(r.status).toBe("committed");
		const id = (r as { created: string[] }).created[0]!;
		h.cmd("article.setBody", { article: id, body: `Ada's sword: [[${ADA}]]\r\n\n\n` });
		expect(h.page(id).body).toBe(`Ada's sword: [[${ADA}]]\n`);
		expect(h.page(ADA).backlinks.map((b) => b.id)).toEqual([id]);
		h.cmd("history.undo", {});
		expect(h.page(id).body).toBe("");
		expect(h.page(ADA).backlinks).toEqual([]);
		h.cmd("history.redo", {});
		expect(h.page(ADA).backlinks.map((b) => b.id)).toEqual([id]);
	});

	it("creates an article for a subject, once", () => {
		const r = h.cmd("article.create", { subject: VALE });
		expect(r.status).toBe("committed");
		expect(h.page(VALE).article).not.toBeNull();
		expect(h.cmd("article.create", { subject: VALE }).status).toBe("rejected");
	});

	it("attaches and detaches subjects", () => {
		const id = (h.cmd("article.create", { title: "The Valley" }) as { created: string[] }).created[0]!;
		h.cmd("article.setAliases", { article: id, aliases: ["Dale", " ", "Dale"] });
		h.cmd("article.setSubject", { article: id, subject: VALE, keepNames: true });
		const p = h.page(VALE);
		expect(p.article).toBe(id);
		expect(p.aliases).toEqual(expect.arrayContaining(["The Valley", "Dale"]));
		h.cmd("article.setSubject", { article: id, subject: null });
		const g = h.page(id);
		expect(g.type).toBe("article");
		expect(g.title).toBe(p.title);
		expect(h.page(VALE).article).toBeNull();
	});

	it("renames the subject through its article", () => {
		h.cmd("article.setTitle", { article: ADA_ARTICLE, title: "Ada Lovelace" });
		expect(h.page(ADA).title).toBe("Ada Lovelace");
	});

	it("refuses to delete home, and confirms deleting the header", () => {
		expect(h.cmd("article.delete", { article: HOME }).status).toBe("rejected");
		const id = (h.cmd("article.create", { title: "Nav" }) as { created: string[] }).created[0]!;
		h.cmd("wiki.setSidebar", { article: id });
		const ask = h.cmd("article.delete", { article: id });
		expect(ask.status).toBe("needsConfirmation");
		if (ask.status !== "needsConfirmation") return;
		expect(ask.prompt.kind).toBe("clearWikiRole");
		expect(h.cmd("article.delete", { article: id, token: ask.token }).status).toBe("committed");
		expect(h.q("wiki.info", {}).sidebar).toBeNull();
	});

	it("rejects a stale token", () => {
		const id = (h.cmd("article.create", { title: "Nav" }) as { created: string[] }).created[0]!;
		h.cmd("wiki.setHeader", { article: id });
		const ask = h.cmd("article.delete", { article: id }) as { token: string };
		h.cmd("article.create", { title: "Other" });
		expect(h.send({ kind: "command", name: "article.delete", args: { article: id, token: ask.token } }).ok).toBe(false);
	});

	it("deletes an article with a subject and clears the back-reference", () => {
		h.cmd("article.delete", { article: ADA_ARTICLE });
		expect(h.page(ADA).article).toBeNull();
	});
});

describe("search", () => {
	it("ranks titles, then aliases, then bodies, folding case and diacritics", () => {
		h.cmd("article.create", { title: "Élder trees", body: "nothing" });
		const hits: SearchHit[] = h.q("search", { text: "elder" });
		expect(hits.map((x) => x.match)).toEqual(["title", "alias"]);
		expect(hits[1]!.detail).toBe("Ada the Elder");
	});

	it("matches links by their display names", () => {
		h.cmd("article.create", { title: "Notes", body: `about [[${OTHER_PLACE}]]` });
		const name = h.page(OTHER_PLACE).title;
		const hits = h.q("search", { text: name });
		expect(hits.some((x) => x.match === "body" && x.detail?.includes(name))).toBe(true);
	});
});

describe("saving", () => {
	it("writes changed files in canonical form, and deletes empty bodies", () => {
		h.cmd("article.setBody", { article: ADA_ARTICLE, body: "" });
		h.cmd("article.setTitle", { article: HOME, title: "Start" });
		const b = h.batch();
		expect(b.deletes).toEqual([`articles/${ADA_ARTICLE}.md`]);
		const home = b.writes.find((w) => w.path === `articles/${HOME}.json`)!;
		expect(text(home)).toContain('"title": "Start"');
		h.ok({ kind: "lifecycle", name: "save.written", args: { batch: b.batch, failed: [] } });
		expect(h.batch().writes).toEqual([]);
	});

	it("makes failed writes dirty again", () => {
		h.cmd("article.setTitle", { article: HOME, title: "Start" });
		const b = h.batch();
		h.ok({ kind: "lifecycle", name: "save.written", args: { batch: b.batch, failed: [`articles/${HOME}.json`] } });
		expect(h.batch().writes.map((w) => w.path)).toEqual([`articles/${HOME}.json`]);
	});

	it("creates a new project that loads again", () => {
		const fresh = new Harness();
		fresh.ok({ kind: "lifecycle", name: "project.create", args: { name: "New" } });
		const b = fresh.batch();
		const loaded = loadProject(b.writes);
		expect(loaded.ok).toBe(true);
		expect(fresh.page(fresh.q("wiki.info", {}).home).title).toBe("Home");
	});
});
