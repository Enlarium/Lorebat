// A subscription whose arguments change often (scrolling, zooming). At most one request is in
// flight; arguments set meanwhile replace each other, and only the latest is sent.
import type { EngineClient, Subscription } from "@lorebat/client";
import type { Queries } from "@lorebat/protocol";

export class LiveQuery<N extends keyof Queries> {
	private sub: Subscription<Queries[N]["result"]> | null = null;
	private busy = false;
	private next: Queries[N]["args"] | null = null;
	private closed = false;
	/** The arguments of the result last delivered. */
	args: Queries[N]["args"] | null = null;
	private sent: Queries[N]["args"] | null = null;

	constructor(
		private readonly client: EngineClient,
		private readonly name: N,
		private readonly onResult: (result: Queries[N]["result"], args: Queries[N]["args"]) => void,
	) {}

	/** Asks for a result with these arguments. */
	request(args: Queries[N]["args"]): void {
		if (this.closed) return;
		this.next = args;
		if (!this.busy) void this.pump();
	}

	/** True when `args` are the latest arguments sent or waiting. */
	wants(args: Queries[N]["args"]): boolean {
		return JSON.stringify(this.next ?? this.sent) === JSON.stringify(args);
	}

	close(): void {
		this.closed = true;
		this.sub?.close();
		this.sub = null;
	}

	private async pump(): Promise<void> {
		this.busy = true;
		while (this.next !== null && !this.closed) {
			const args = this.next;
			this.next = null;
			this.sent = args;
			try {
				if (!this.sub) {
					const sub = await this.client.subscribe(this.name, args);
					if (this.closed) {
						sub.close();
						break;
					}
					this.sub = sub;
					this.args = args;
					sub.onChange((r) => {
						if (!("error" in (r as object))) this.onResult(r, this.args!);
					});
					this.onResult(sub.current, args);
				} else {
					this.args = args;
					await this.sub.update(args);
				}
			} catch (e) {
				console.error(`${this.name} failed`, e);
			}
		}
		this.busy = false;
	}
}
