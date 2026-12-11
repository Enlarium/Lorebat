import { afterEach, describe, expect, it, vi } from "vitest";
import type { EngineMessage, Request } from "@lorebat/protocol";
import { EngineClient, EngineRequestError } from "../src/index.js";

function setup() {
	const sent: Request[] = [];
	const worker = {
		onmessage: null as ((e: { data: EngineMessage }) => void) | null,
		onerror: null as ((e: { message: string }) => void) | null,
		onmessageerror: null as ((e: object) => void) | null,
		postMessage: (r: Request) => void sent.push(r),
		terminate: vi.fn(),
	};
	const client = new EngineClient(worker as unknown as Worker);
	const reply = (data: EngineMessage) => worker.onmessage!({ data });
	return { client, worker, sent, reply };
}

const query = (c: EngineClient) => c.query("wiki.info", {});

afterEach(() => vi.restoreAllMocks());

describe("EngineClient", () => {
	it("matches responses to requests", async () => {
		const { client, sent, reply } = setup();
		const a = query(client);
		const b = query(client);
		reply({ id: sent[1]!.id, ok: true, result: "b" });
		reply({ id: sent[0]!.id, ok: true, result: "a" });
		expect(await Promise.all([a, b])).toEqual(["a", "b"]);
	});

	it("rejects with the engine's error", async () => {
		const { client, sent, reply } = setup();
		const a = query(client);
		reply({ id: sent[0]!.id, ok: false, error: { code: "internal", message: "boom" } });
		await expect(a).rejects.toThrow(EngineRequestError);
		await expect(a).rejects.toThrow("boom");
	});

	it.each(["onerror", "onmessageerror"] as const)("rejects what is waiting and says so on %s", async (event) => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const { client, worker } = setup();
		const failed = vi.fn();
		client.onFailure(failed);
		const a = query(client);
		worker[event]!({ message: "crashed" });
		await expect(a).rejects.toThrow(EngineRequestError);
		expect(failed).toHaveBeenCalledOnce();
	});

	it("rejects, rather than leaving waiting, requests around termination", async () => {
		const { client, sent } = setup();
		const a = query(client);
		client.terminate();
		await expect(a).rejects.toThrow("closed");
		await expect(query(client)).rejects.toThrow("closed");
		expect(sent).toHaveLength(1);
	});

	it("drops a push older than one already shown", async () => {
		const { client, sent, reply } = setup();
		const subscribing = client.subscribe("wiki.info", {});
		reply({ id: sent[0]!.id, ok: true, result: { sub: 1, revision: 2, result: "two" } });
		const sub = await subscribing;
		reply({ sub: 1, revision: 1, result: "one" });
		expect(sub.current).toBe("two");
		reply({ sub: 1, revision: 3, result: "three" });
		expect(sub.current).toBe("three");
	});
});
