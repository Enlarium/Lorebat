// An engine driven through its message protocol, as the client would.
import type { CommandResult, Commands, LoadSummary, Page, Queries, Request, Response, WriteBatch } from "@lorebat/protocol";
import { Engine } from "../src/index.js";
import { readFixture, uuid } from "./helpers.js";

export type Req = Request extends infer R ? (R extends unknown ? Omit<R, "id"> : never) : never;

export class Harness {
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

