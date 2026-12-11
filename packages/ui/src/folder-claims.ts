// Keeps two tabs from writing one folder (docs/app/storage.md#one-tab-per-folder).
//
// A tab with a project holds a Web Lock for it. To open a folder, a tab asks the others over a
// BroadcastChannel whether any of them has it, and waits for as many answers as there are lock
// holders. The whole step runs under one lock, so two tabs can't both be told it is free.

const OPEN_LOCK = "lorebat:open";
const HELD_PREFIX = "lorebat:project:";

export interface Channel {
	postMessage(message: unknown): void;
	addEventListener(type: "message", listener: (e: MessageEvent) => void): void;
	removeEventListener(type: "message", listener: (e: MessageEvent) => void): void;
}

type Message =
	| { type: "ask"; id: string; dir: FileSystemDirectoryHandle }
	| { type: "answer"; id: string; tab: string; same: boolean };

export class FolderClaims {
	private readonly tab = crypto.randomUUID();
	private readonly held = new Set<FileSystemDirectoryHandle>();
	private next = 0;

	constructor(
		private readonly channel: Channel,
		private readonly locks: Pick<LockManager, "request" | "query">,
		private readonly timeoutMs = 3000,
	) {
		channel.addEventListener("message", (e) => void this.answer(e.data as Message));
	}

	/**
	 * Claims `dir`, returning the function that gives it up, or null if it is already open.
	 * `openAnyway` decides when another tab doesn't answer.
	 */
	claim(dir: FileSystemDirectoryHandle, openAnyway: () => boolean): Promise<(() => void) | null> {
		return this.locks.request(OPEN_LOCK, async () => {
			if (await this.has(dir)) return null;
			const others = await this.otherTabs();
			if (others > 0) {
				const answer = await this.askOthers(dir, others);
				if (answer === "taken" || (answer === "silent" && !openAnyway())) return null;
			}
			return this.hold(dir);
		}) as Promise<(() => void) | null>;
	}

	private async has(dir: FileSystemDirectoryHandle): Promise<boolean> {
		for (const h of this.held) if (await h.isSameEntry(dir)) return true;
		return false;
	}

	private async otherTabs(): Promise<number> {
		const { held = [] } = await this.locks.query();
		const tabs = new Set(held.flatMap((l) => (l.name?.startsWith(HELD_PREFIX) ? [l.name.slice(HELD_PREFIX.length).split("/")[0]] : [])));
		tabs.delete(this.tab);
		return tabs.size;
	}

	private askOthers(dir: FileSystemDirectoryHandle, count: number): Promise<"free" | "taken" | "silent"> {
		const id = crypto.randomUUID();
		return new Promise((resolve) => {
			const answered = new Set<string>();
			const done = (result: "free" | "taken" | "silent") => {
				clearTimeout(timer);
				this.channel.removeEventListener("message", listen);
				resolve(result);
			};
			const listen = (e: MessageEvent) => {
				const m = e.data as Message;
				if (m.type !== "answer" || m.id !== id) return;
				if (m.same) return done("taken");
				answered.add(m.tab);
				if (answered.size >= count) done("free");
			};
			const timer = setTimeout(() => done("silent"), this.timeoutMs);
			this.channel.addEventListener("message", listen);
			this.channel.postMessage({ type: "ask", id, dir } satisfies Message);
		});
	}

	private async answer(m: Message): Promise<void> {
		if (m.type !== "ask" || this.held.size === 0) return;
		this.channel.postMessage({ type: "answer", id: m.id, tab: this.tab, same: await this.has(m.dir) } satisfies Message);
	}

	/** Takes this project's lock; resolves once it is granted. */
	private hold(dir: FileSystemDirectoryHandle): Promise<() => void> {
		this.held.add(dir);
		return new Promise((granted) => {
			void this.locks.request(`${HELD_PREFIX}${this.tab}/${this.next++}`, () => {
				return new Promise<void>((unlock) => {
					granted(() => {
						this.held.delete(dir);
						unlock();
					});
				});
			});
		});
	}
}
