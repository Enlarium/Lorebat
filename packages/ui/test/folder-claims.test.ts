import { describe, expect, it } from "vitest";
import { FolderClaims, type Channel } from "../src/folder-claims.js";

/** One browser's tabs: a shared lock table and channel. Handles are plain objects here. */
function browser() {
	const listeners = new Set<{ owner: object; listen: (e: MessageEvent) => void }>();
	const held: { name: string }[] = [];
	const queues = new Map<string, Promise<unknown>>();
	const locks = {
		request(name: string, run: () => unknown) {
			const next = (queues.get(name) ?? Promise.resolve()).then(async () => {
				const lock = { name };
				held.push(lock);
				try {
					return await run();
				} finally {
					held.splice(held.indexOf(lock), 1);
				}
			});
			queues.set(name, next);
			return next;
		},
		query: async () => ({ held: [...held] }),
	} as unknown as LockManager;
	const tab = (silent = false) => {
		const owner = {};
		const channel: Channel = {
			postMessage: (data) => queueMicrotask(() => listeners.forEach((l) => l.owner !== owner && l.listen({ data } as MessageEvent))),
			addEventListener: (_, listen) => void (silent || listeners.add({ owner, listen })),
			removeEventListener: (_, listen) => listeners.forEach((l) => l.listen === listen && listeners.delete(l)),
		};
		return new FolderClaims(channel, locks, 20);
	};
	return { tab };
}

const folder = (id: string) => ({ id, isSameEntry: async (other: unknown) => (other as { id: string }).id === id }) as unknown as FileSystemDirectoryHandle;
const never = () => {
	throw new Error("shouldn't ask");
};

describe("one folder, one tab", () => {
	it("refuses a folder another tab has, and allows it once given up", async () => {
		const { tab } = browser();
		const a = tab(), b = tab();
		const release = await a.claim(folder("x"), never);
		expect(release).not.toBeNull();
		expect(await b.claim(folder("x"), never)).toBeNull();
		release!();
		await new Promise((r) => setTimeout(r, 0));
		expect(await b.claim(folder("x"), never)).not.toBeNull();
	});

	it("allows different folders", async () => {
		const { tab } = browser();
		expect(await tab().claim(folder("x"), never)).not.toBeNull();
		expect(await tab().claim(folder("y"), never)).not.toBeNull();
	});

	it("lets only one of two racing tabs in", async () => {
		const { tab } = browser();
		const both = await Promise.all([tab().claim(folder("x"), never), tab().claim(folder("x"), never)]);
		expect(both.filter(Boolean)).toHaveLength(1);
	});

	it("refuses a second claim in the same tab", async () => {
		const a = browser().tab();
		await a.claim(folder("x"), never);
		expect(await a.claim(folder("x"), never)).toBeNull();
	});

	it.each([true, false])("asks when a tab doesn't answer (open anyway: %s)", async (anyway) => {
		const { tab } = browser();
		await tab(true).claim(folder("x"), never);
		const claim = await tab().claim(folder("x"), () => anyway);
		expect(claim !== null).toBe(anyway);
	});
});
