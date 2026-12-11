// A typed, async proxy for one project's engine: docs/app/architecture.md#layers.
// It owns request ids and subscriptions, and drops results older than one already shown.
import type { CommandResult, Commands, EngineMessage, EnginePort, LifecycleRequests, Notice, Push, Queries, Request, Response } from "@lorebat/protocol";
import type { EngineError } from "@lorebat/protocol";

export class EngineRequestError extends Error {
	constructor(readonly error: EngineError) {
		super(error.message);
		this.name = "EngineRequestError";
	}
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export interface Subscription<R> {
	/** The latest result. */
	readonly current: R;
	update(args: unknown): Promise<void>;
	close(): void;
	onChange(listener: (result: R) => void): () => void;
}

export class EngineClient implements EnginePort {
	private nextId = 1;
	private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
	private subs = new Map<number, { revision: number; deliver: (result: unknown) => void }>();
	private notices = new Set<(n: Notice) => void>();
	private failures = new Set<(message: string) => void>();
	private terminated = false;

	constructor(private readonly worker: Worker) {
		worker.onmessage = (e: MessageEvent<EngineMessage>) => this.receive(e.data);
		// The worker threw outside a request, or sent something unreadable. Any pending request may
		// never be answered, so none is left waiting.
		worker.onerror = (e) => this.fail(e.message || "the engine stopped unexpectedly", e);
		worker.onmessageerror = (e) => this.fail("a message from the engine couldn't be read", e);
	}

	command<N extends keyof Commands>(name: N, args: Commands[N]): Promise<CommandResult> {
		return this.request({ kind: "command", name, args }) as Promise<CommandResult>;
	}

	query<N extends keyof Queries>(name: N, args: Queries[N]["args"]): Promise<Queries[N]["result"]> {
		return this.request({ kind: "query", name, args }) as Promise<Queries[N]["result"]>;
	}

	lifecycle<N extends keyof LifecycleRequests>(name: N, args: LifecycleRequests[N]["args"], transfer: ArrayBuffer[] = []): Promise<LifecycleRequests[N]["result"]> {
		return this.request({ kind: "lifecycle", name, args }, transfer) as Promise<LifecycleRequests[N]["result"]>;
	}

	onNotice(listener: (notice: Notice) => void): () => void {
		this.notices.add(listener);
		return () => this.notices.delete(listener);
	}

	/** Told when the worker fails. */
	onFailure(listener: (message: string) => void): () => void {
		this.failures.add(listener);
		return () => this.failures.delete(listener);
	}

	async subscribe<N extends keyof Queries>(name: N, args: Queries[N]["args"]): Promise<Subscription<Queries[N]["result"]>> {
		type R = Queries[N]["result"];
		const first = (await this.request({ kind: "subscribe", name, args })) as { sub: number; revision: number; result: R };
		const listeners = new Set<(r: R) => void>();
		let current = first.result;
		const state = {
			revision: first.revision,
			deliver: (r: unknown) => {
				current = r as R;
				listeners.forEach((l) => l(current));
			},
		};
		this.subs.set(first.sub, state);
		return {
			get current() {
				return current;
			},
			update: async (newArgs) => {
				const r = (await this.request({ kind: "resubscribe", sub: first.sub, args: newArgs })) as { revision: number; result: R };
				state.revision = r.revision;
				state.deliver(r.result);
			},
			close: () => {
				this.subs.delete(first.sub);
				void this.request({ kind: "unsubscribe", sub: first.sub }).catch(() => {});
			},
			onChange: (l) => {
				listeners.add(l);
				return () => listeners.delete(l);
			},
		};
	}

	terminate(): void {
		this.terminated = true;
		this.worker.terminate();
		this.rejectPending({ code: "notOpen", message: "the engine was closed" });
	}

	private fail(message: string, event: unknown): void {
		console.error("engine worker error", event);
		this.rejectPending({ code: "internal", message });
		this.failures.forEach((l) => l(message));
	}

	private rejectPending(error: EngineError): void {
		for (const p of this.pending.values()) p.reject(new EngineRequestError(error));
		this.pending.clear();
	}

	private request(req: DistributiveOmit<Request, "id">, transfer: ArrayBuffer[] = []): Promise<unknown> {
		if (this.terminated) return Promise.reject(new EngineRequestError({ code: "notOpen", message: "the engine was closed" }));
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			this.worker.postMessage({ ...req, id }, transfer);
		});
	}

	private receive(m: EngineMessage): void {
		if ("notice" in m) {
			this.notices.forEach((l) => l(m));
		} else if ("sub" in m) {
			const push = m as Push;
			const s = this.subs.get(push.sub);
			// Drop a result older than one already shown.
			if (!s || push.revision < s.revision) return;
			s.revision = push.revision;
			s.deliver(push.result);
		} else {
			const r = m as Response;
			const p = this.pending.get(r.id);
			if (!p) return;
			this.pending.delete(r.id);
			if (r.ok) p.resolve(r.result);
			else p.reject(new EngineRequestError(r.error));
		}
	}
}
