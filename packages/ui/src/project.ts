// One open project: its engine worker, client and storage adapter
// (docs/design/engine-boundary.md#multiple-projects).
import { EngineClient } from "@lorebat/client";
import { FsaProject, type StorageEvents } from "@lorebat/storage-fsa";
import type { LoadSummary } from "@lorebat/protocol";

export interface OpenProject {
	client: EngineClient;
	storage: FsaProject;
	summary: LoadSummary;
	close(): Promise<void>;
}

function startEngine(): EngineClient {
	// The worker is the engine's entry point. It is named by path, not imported, so the UI
	// never links against the engine's internals (docs/design/engine-boundary.md#module-layout).
	const worker = new Worker(new URL("../../engine/src/worker.ts", import.meta.url), { type: "module", name: "lorebat-engine" });
	return new EngineClient(worker);
}

export async function openProject(dir: FileSystemDirectoryHandle, events: StorageEvents, create?: { name: string }): Promise<OpenProject> {
	const client = startEngine();
	try {
		const { project: storage, summary } = create ? await FsaProject.create(dir, create.name, client, events) : await FsaProject.open(dir, client, events);
		return {
			client,
			storage,
			summary,
			async close() {
				await storage.close();
				await client.lifecycle("project.close", {}).catch(() => {});
				client.terminate();
			},
		};
	} catch (e) {
		client.terminate();
		throw e;
	}
}

// ---------------------------------------------------------------------------
// The last folder, kept by the app shell in IndexedDB, never in a project.

const DB = "lorebat-app";

function db(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () => req.result.createObjectStore("handles");
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

export async function rememberFolder(dir: FileSystemDirectoryHandle): Promise<void> {
	const d = await db();
	d.transaction("handles", "readwrite").objectStore("handles").put(dir, "last");
}

export async function lastFolder(): Promise<FileSystemDirectoryHandle | null> {
	try {
		const d = await db();
		return await new Promise((resolve) => {
			const req = d.transaction("handles").objectStore("handles").get("last");
			req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle | undefined) ?? null);
			req.onerror = () => resolve(null);
		});
	} catch {
		return null;
	}
}
