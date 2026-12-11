// Projects kept in the browser's private file system (OPFS), for browsers that can't open a
// folder: docs/app/storage.md#projects-in-the-browser.
//
// Each is an ordinary project folder, `projects/<random id>/`, so `FsaProject` reads and writes
// it like any other. There is no registry: a project's name is read from its own project.json.
import { unzipSync, zipSync } from "fflate";
import { checkMarker, NotAProjectError, writeFile } from "./index.js";

export interface BrowserProject {
	/** The folder's name in the private file system. */
	id: string;
	/** From project.json, or null if that can't be read. */
	name: string | null;
	dir: FileSystemDirectoryHandle;
}

/** The folder that holds the browser's projects, or why this browser can't keep any. */
export async function browserStorage(): Promise<{ projects: FileSystemDirectoryHandle } | { unsupported: string }> {
	if (!navigator.storage?.getDirectory) return { unsupported: "This browser has no private file storage." };
	if (typeof FileSystemFileHandle === "undefined" || !("createWritable" in FileSystemFileHandle.prototype)) {
		return { unsupported: "This browser can't write to its private file storage. Update it to a newer version." };
	}
	try {
		const root = await navigator.storage.getDirectory();
		return { projects: await root.getDirectoryHandle("projects", { create: true }) };
	} catch (e) {
		console.error("opening private file storage", e);
		return { unsupported: "The browser blocked its private file storage. Private windows and blocked site data do this." };
	}
}

export async function listProjects(projects: FileSystemDirectoryHandle): Promise<BrowserProject[]> {
	const out: BrowserProject[] = [];
	for await (const [id, handle] of projects.entries()) {
		if (handle.kind !== "directory") continue;
		const dir = handle as FileSystemDirectoryHandle;
		out.push({ id, dir, name: await projectName(dir) });
	}
	return out.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
}

async function projectName(dir: FileSystemDirectoryHandle): Promise<string | null> {
	try {
		const file = await (await dir.getFileHandle("project.json")).getFile();
		const name = (JSON.parse(await file.text()) as { name?: unknown } | null)?.name;
		return typeof name === "string" && name !== "" ? name : null;
	} catch {
		return null;
	}
}

/** A new, empty project folder. */
export async function newProjectFolder(projects: FileSystemDirectoryHandle): Promise<{ id: string; dir: FileSystemDirectoryHandle }> {
	const id = crypto.randomUUID();
	return { id, dir: await projects.getDirectoryHandle(id, { create: true }) };
}

export async function removeProject(projects: FileSystemDirectoryHandle, id: string): Promise<void> {
	await projects.removeEntry(id, { recursive: true });
}

/** Every file of the project, including those the format ignores, under one folder in a zip. */
export async function exportZip(dir: FileSystemDirectoryHandle, folder: string): Promise<Uint8Array> {
	const files: Record<string, Uint8Array> = {};
	const add = async (from: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
		for await (const [name, handle] of from.entries()) {
			if (handle.kind === "directory") await add(handle as FileSystemDirectoryHandle, `${prefix}${name}/`);
			else files[prefix + name] = new Uint8Array(await (await (handle as FileSystemFileHandle).getFile()).arrayBuffer());
		}
	};
	await add(dir, `${folder}/`);
	return zipSync(files);
}

/**
 * Unpacks a zipped project into a new folder, never over an existing one. project.json may be at
 * the zip's root or in its one top folder. On any failure nothing is left behind.
 */
export async function importZip(projects: FileSystemDirectoryHandle, zip: Uint8Array): Promise<{ id: string; dir: FileSystemDirectoryHandle }> {
	const files = projectFiles(zip);
	const created = await newProjectFolder(projects);
	try {
		for (const [path, bytes] of files) await writeFile(created.dir, path, bytes);
		await checkMarker(created.dir);
	} catch (e) {
		await removeProject(projects, created.id).catch(() => {});
		throw e;
	}
	return created;
}

/** The zip's files by their path in the project. */
function projectFiles(zip: Uint8Array): [string, Uint8Array][] {
	let entries: [string, Uint8Array][];
	try {
		// Folder entries have no content; "__MACOSX" is what macOS adds beside the real files.
		entries = Object.entries(unzipSync(zip, { filter: (f) => !f.name.endsWith("/") && !f.name.startsWith("__MACOSX/") }));
	} catch {
		throw new NotAProjectError("This file isn't a readable zip.");
	}
	let prefix = "";
	if (!entries.some(([path]) => path === "project.json")) {
		const top = entries[0]?.[0].split("/")[0];
		prefix = `${top}/`;
		if (!entries.every(([path]) => path.startsWith(prefix)) || !entries.some(([path]) => path === `${prefix}project.json`)) {
			throw new NotAProjectError("Not a Lorebat project: the zip has no project.json at its top.");
		}
	}
	return entries.map(([path, bytes]) => {
		const inside = path.slice(prefix.length);
		if (inside.includes("\\") || inside.split("/").some((part) => part === "" || part === "." || part === "..")) {
			throw new NotAProjectError(`The zip has an unusable file path: ${path}`);
		}
		return [inside, bytes];
	});
}
