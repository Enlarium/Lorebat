// The engine's message loop: one worker per open project
// (docs/design/engine-boundary.md#multiple-projects).
/// <reference lib="webworker" />
import type { EngineMessage, Request } from "@lorebat/protocol";
import { Engine } from "./engine.js";

const scope = self as unknown as DedicatedWorkerGlobalScope;

const engine = new Engine((message: EngineMessage, transfer?: Transferable[]) => scope.postMessage(message, transfer ?? []));

scope.onmessage = (event: MessageEvent<Request>) => {
	const response = engine.handle(event.data);
	// Write batches transfer their buffers rather than copying them.
	const result = response.ok ? (response.result as { writes?: { bytes: Uint8Array }[] } | null) : null;
	const transfer = result && Array.isArray(result.writes) ? result.writes.map((w) => w.bytes.buffer as ArrayBuffer) : [];
	scope.postMessage(response, transfer);
};
