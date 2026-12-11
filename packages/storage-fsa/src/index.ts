// The File System Access storage adapter: docs/app/storage.md.
//
// It holds one project's directory handle, reads and writes files as bytes, saves
// automatically, and notices changes made outside the app. It never looks inside files,
// except for the format marker in project.json, which it checks before anything else.
import type { EnginePort, LoadSummary, ProjectFile } from "@lorebat/protocol";

export * from "./browser-projects.js";

export type SaveState = "saved" | "saving" | "unsaved" | "conflict" | "error";

export interface StorageEvents {
	/** The save indicator changed. `detail` explains an error. */
	onState?(state: SaveState, detail?: string): void;
	/** Files changed outside the app; saving is paused until `resolveConflict`. */
	onExternalChange?(): void;
}

export class NotAProjectError extends Error {
	override name = "NotAProjectError";
}

interface Stamp {
	lastModified: number;
	size: number;
}

const CHUNK_BYTES = 8 * 1024 * 1024;
const DEBOUNCE_MS = 1000;
const MAX_DELAY_MS = 10_000;
const MARKER = "lorebat";
/** The files a new project writes at its root (docs/format/project-layout.md#root-entities). */
const ROOT_FILES = ["project.json", "timeline.json", "wiki.json", "settings.json", "view.json"];

export class FsaProject {
	private snapshot = new Map<string, Stamp>();
	private state: SaveState = "saved";
	private debounce: ReturnType<typeof setTimeout> | undefined;
	private deadline: ReturnType<typeof setTimeout> | undefined;
	private flushing: Promise<void> = Promise.resolve();
	private paused = false;
	/** Whether the engine holds changes that aren't on disk, and how many times it has said so. */
	private unsaved = false;
	private edits = 0;
	private unsubscribe: () => void;
	private readonly onVisibility = () => {
		if (document.visibilityState === "hidden") void this.flush();
	};
	private readonly onFocus = () => void this.checkExternal().catch((e: unknown) => this.setState("error", e instanceof Error ? e.message : String(e)));
	private readonly onBeforeUnload = (e: BeforeUnloadEvent) => {
		if (this.unsaved) e.preventDefault();
	};

	private constructor(
		readonly root: FileSystemDirectoryHandle,
		private readonly engine: EnginePort,
		private readonly events: StorageEvents,
	) {
		this.unsubscribe = engine.onNotice((n) => {
			if (n.notice === "dirty") this.markDirty();
		});
		document.addEventListener("visibilitychange", this.onVisibility);
		window.addEventListener("focus", this.onFocus);
		window.addEventListener("beforeunload", this.onBeforeUnload);
	}

	/** Opens the project in `root`: checks the marker, then streams every file to the engine. */
	static async open(root: FileSystemDirectoryHandle, engine: EnginePort, events: StorageEvents = {}): Promise<{ project: FsaProject; summary: LoadSummary }> {
		await checkMarker(root);
		const project = new FsaProject(root, engine, events);
		try {
			return { project, summary: await project.load() };
		} catch (e) {
			project.detach();
			throw e;
		}
	}

	private async load(): Promise<LoadSummary> {
		const engine = this.engine;
		const files = await this.readAll();
		await engine.lifecycle("project.open.begin", {});
		let chunk: ProjectFile[] = [];
		let size = 0;
		const send = async () => {
			if (chunk.length === 0) return;
			await engine.lifecycle("project.open.files", { files: chunk }, chunk.map((f) => f.bytes.buffer as ArrayBuffer));
			chunk = [];
			size = 0;
		};
		for (const f of files) {
			chunk.push(f);
			size += f.bytes.byteLength;
			if (size >= CHUNK_BYTES) await send();
		}
		await send();
		return engine.lifecycle("project.open.end", {});
	}

	/** Creates a new project in `root`, which must not hold one already, and saves it at once. */
	static async create(root: FileSystemDirectoryHandle, name: string, engine: EnginePort, events: StorageEvents = {}): Promise<{ project: FsaProject; summary: LoadSummary }> {
		const taken: string[] = [];
		for (const file of ROOT_FILES) if (await exists(root, file)) taken.push(file);
		if (taken.includes("project.json")) throw new Error("This folder already has a project.json. Open it instead.");
		if (taken.length > 0) throw new Error(`A new project would overwrite ${taken.join(", ")}. Choose another folder.`);
		const project = new FsaProject(root, engine, events);
		try {
			project.snapshot = await project.scan();
			const summary = await engine.lifecycle("project.create", { name });
			project.markDirty();
			await project.flush();
			return { project, summary };
		} catch (e) {
			project.detach();
			throw e;
		}
	}

	get saveState(): SaveState {
		return this.state;
	}

	/** Writes everything dirty now (Ctrl+S, leaving, closing). One batch at a time. */
	flush(): Promise<void> {
		clearTimeout(this.debounce);
		clearTimeout(this.deadline);
		this.debounce = this.deadline = undefined;
		this.flushing = this.flushing.then(() => this.writeBatch());
		return this.flushing;
	}

	/** After an external change: overwrite with the session's state, or let the caller reload. */
	async resolveConflict(choice: "overwrite" | "reload"): Promise<void> {
		if (choice === "reload") return;
		this.snapshot = await this.scan();
		this.paused = false;
		await this.flush();
	}

	/** Compares the folder with the last snapshot. Pauses saving on a difference. */
	checkExternal(): Promise<boolean> {
		// Between batches, so a half-written one isn't taken for an outside change.
		const check = this.flushing.then(() => this.compare());
		this.flushing = check.then(
			() => {},
			() => {},
		);
		return check;
	}

	private async compare(): Promise<boolean> {
		if (this.paused) return true;
		const now = await this.scan();
		let changed = now.size !== this.snapshot.size;
		if (!changed) {
			for (const [path, s] of now) {
				const old = this.snapshot.get(path);
				if (!old || old.lastModified !== s.lastModified || old.size !== s.size) {
					changed = true;
					break;
				}
			}
		}
		if (changed) {
			this.paused = true;
			this.setState("conflict");
			this.events.onExternalChange?.();
		}
		return changed;
	}

	/** Flushes, and says whether everything is now on disk. Ask before closing. */
	async save(): Promise<boolean> {
		await this.flush();
		return !this.unsaved;
	}

	/** Lets go of the folder without writing. The caller then closes the engine. */
	detach(): void {
		this.unsubscribe();
		clearTimeout(this.debounce);
		clearTimeout(this.deadline);
		document.removeEventListener("visibilitychange", this.onVisibility);
		window.removeEventListener("focus", this.onFocus);
		window.removeEventListener("beforeunload", this.onBeforeUnload);
	}

	// -----------------------------------------------------------------------

	private markDirty(): void {
		this.unsaved = true;
		this.edits++;
		if (this.state === "saved") this.setState("unsaved");
		clearTimeout(this.debounce);
		this.debounce = setTimeout(() => void this.flush(), DEBOUNCE_MS);
		this.deadline ??= setTimeout(() => void this.flush(), MAX_DELAY_MS);
	}

	private async writeBatch(): Promise<void> {
		if (this.paused) return;
		try {
			if (await this.compare()) return;
			const seen = this.edits;
			const batch = await this.engine.lifecycle("save.batch", {});
			if (batch.writes.length === 0 && batch.deletes.length === 0) {
				this.settle(seen);
				return;
			}
			this.setState("saving");
			const failed: string[] = [];
			for (const f of batch.writes) {
				try {
					const file = await writeFile(this.root, f.path, f.bytes);
					this.snapshot.set(f.path, { lastModified: file.lastModified, size: file.size });
				} catch (e) {
					console.error(`writing ${f.path}`, e);
					failed.push(f.path);
				}
			}
			for (const path of batch.deletes) {
				try {
					await deleteFile(this.root, path);
					this.snapshot.delete(path);
				} catch (e) {
					console.error(`deleting ${path}`, e);
					failed.push(path);
				}
			}
			await this.engine.lifecycle("save.written", { batch: batch.batch, failed });
			if (failed.length > 0) this.setState("error", `${failed.length} file(s) could not be saved`);
			else this.settle(seen);
		} catch (e) {
			this.setState("error", e instanceof Error ? e.message : String(e));
		}
	}

	/** A batch is written. Changes reported since it was asked for are still to be saved. */
	private settle(seen: number): void {
		if (this.edits === seen) this.unsaved = false;
		this.setState(this.unsaved ? "unsaved" : "saved");
	}

	private setState(state: SaveState, detail?: string): void {
		this.state = state;
		this.events.onState?.(state, detail);
	}

	private async readAll(): Promise<ProjectFile[]> {
		const out: ProjectFile[] = [];
		this.snapshot = new Map();
		for await (const [path, handle] of walk(this.root, "")) {
			const file = await handle.getFile();
			this.snapshot.set(path, { lastModified: file.lastModified, size: file.size });
			out.push({ path, bytes: new Uint8Array(await file.arrayBuffer()) });
		}
		return out;
	}

	private async scan(): Promise<Map<string, Stamp>> {
		const out = new Map<string, Stamp>();
		for await (const [path, handle] of walk(this.root, "")) {
			const file = await handle.getFile();
			out.set(path, { lastModified: file.lastModified, size: file.size });
		}
		return out;
	}
}

// ---------------------------------------------------------------------------
// File helpers

/** Every file below `dir`, skipping entries whose name starts with "." at any depth. */
async function* walk(dir: FileSystemDirectoryHandle, prefix: string): AsyncGenerator<[string, FileSystemFileHandle]> {
	for await (const [name, handle] of dir.entries()) {
		if (name.startsWith(".")) continue;
		const path = prefix + name;
		if (handle.kind === "directory") {
			// Only the root's typed folders matter to a project; don't descend into deep trees.
			if (prefix === "") yield* walk(handle as FileSystemDirectoryHandle, path + "/");
		} else {
			yield [path, handle as FileSystemFileHandle];
		}
	}
}

async function fileIn(dir: FileSystemDirectoryHandle, name: string): Promise<FileSystemFileHandle | null> {
	try {
		return await dir.getFileHandle(name);
	} catch {
		return null;
	}
}

/** Whether something named `name` is in `dir`. Any other failure is thrown, not read as "no". */
async function exists(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
	try {
		await dir.getFileHandle(name);
		return true;
	} catch (e) {
		if (!(e instanceof DOMException)) throw e;
		if (e.name === "NotFoundError") return false;
		if (e.name === "TypeMismatchError") return true; // a folder by that name
		throw e;
	}
}

export async function checkMarker(root: FileSystemDirectoryHandle): Promise<void> {
	const handle = await fileIn(root, "project.json");
	if (!handle) throw new NotAProjectError("Not a Lorebat project: there is no project.json.");
	let value: unknown;
	try {
		value = JSON.parse(await (await handle.getFile()).text());
	} catch {
		throw new NotAProjectError("Not a Lorebat project: project.json is not valid JSON.");
	}
	const v = value as Record<string, unknown> | null;
	if (typeof v !== "object" || v === null || v["type"] !== "project" || v["format"] !== MARKER) {
		throw new NotAProjectError(`Not a Lorebat project: project.json lacks "type": "project" and "format": "${MARKER}".`);
	}
}

async function parentOf(root: FileSystemDirectoryHandle, path: string, create: boolean): Promise<[FileSystemDirectoryHandle, string]> {
	const parts = path.split("/");
	const name = parts.pop()!;
	let dir = root;
	for (const p of parts) dir = await dir.getDirectoryHandle(p, { create });
	return [dir, name];
}

export async function writeFile(root: FileSystemDirectoryHandle, path: string, bytes: Uint8Array): Promise<File> {
	const [dir, name] = await parentOf(root, path, true);
	const isNew = !(await exists(dir, name));
	const handle = await dir.getFileHandle(name, { create: true });
	try {
		const w = await handle.createWritable();
		await w.write(bytes as Uint8Array<ArrayBuffer>);
		await w.close();
	} catch (e) {
		// Creating the handle made an empty file. Left there it would read as an outside change,
		// and keep the project from opening.
		if (isNew) await dir.removeEntry(name).catch(() => {});
		throw e;
	}
	return handle.getFile();
}

async function deleteFile(root: FileSystemDirectoryHandle, path: string): Promise<void> {
	try {
		const [dir, name] = await parentOf(root, path, false);
		await dir.removeEntry(name);
	} catch (e) {
		if (e instanceof DOMException && e.name === "NotFoundError") return;
		throw e;
	}
}
