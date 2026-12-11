// One open project: its engine worker, client and storage adapter
// (docs/app/architecture.md#multiple-projects).
import { EngineClient } from "@lorebat/client";
import { FsaProject, type StorageEvents } from "@lorebat/storage-fsa";
import type { LoadSummary } from "@lorebat/protocol";
import { reportError } from "./errors.js";
import { FolderClaims } from "./folder-claims.js";

export interface OpenProject {
	client: EngineClient;
	storage: FsaProject;
	summary: LoadSummary;
	/** The project is kept in the browser's private storage, not a folder the user picked. */
	browser: boolean;
	/** Its folder. */
	dir: FileSystemDirectoryHandle;
	/** Writes nothing: save first (`storage.save`). */
	close(): Promise<void>;
}

function startEngine(): EngineClient {
	// The worker is the engine's entry point. It is named by path, not imported, so the UI
	// never links against the engine's internals (docs/app/architecture.md#module-layout).
	const worker = new Worker(new URL("../../engine/src/worker.ts", import.meta.url), { type: "module", name: "lorebat-engine" });
	const client = new EngineClient(worker);
	client.onFailure((message) => reportError("The engine failed; reload the page before editing further", message));
	return client;
}

let claims: FolderClaims | undefined;

/** Reserves the folder for this tab, so that two never write it. Returns the release. */
export async function claimFolder(dir: FileSystemDirectoryHandle): Promise<() => void> {
	claims ??= new FolderClaims(new BroadcastChannel("lorebat:folders"), navigator.locks);
	const release = await claims.claim(dir, () => window.confirm("Another Lorebat tab has a project open and isn't answering. If it has this folder open, the two will overwrite each other. Open anyway?"));
	if (!release) throw new Error("This folder is already open in another tab.");
	return release;
}

export async function openProject(dir: FileSystemDirectoryHandle, events: StorageEvents, { create, browser = false }: { create?: { name: string } | undefined; browser?: boolean } = {}): Promise<OpenProject> {
	const release = await claimFolder(dir);
	let client: EngineClient | undefined;
	try {
		const engine = (client = startEngine());
		const { project: storage, summary } = create ? await FsaProject.create(dir, create.name, engine, events) : await FsaProject.open(dir, engine, events);
		return {
			client: engine,
			storage,
			summary,
			browser,
			dir,
			async close() {
				storage.detach();
				await engine.lifecycle("project.close", {}).catch(() => {});
				engine.terminate();
				release();
			},
		};
	} catch (e) {
		client?.terminate();
		release();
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
