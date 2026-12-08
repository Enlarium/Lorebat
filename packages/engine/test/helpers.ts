import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { ProjectFile } from "@lorebat/protocol";

export const FIXTURES = fileURLToPath(new URL("./fixtures/", import.meta.url));

/** Reads a fixture folder as the storage adapter would: every file, as bytes. */
export function readFixture(name: string): ProjectFile[] {
	const root = join(FIXTURES, name);
	const out: ProjectFile[] = [];
	const walk = (dir: string) => {
		for (const e of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, e.name);
			if (e.isDirectory()) walk(full);
			else out.push({ path: relative(root, full).split(sep).join("/"), bytes: new Uint8Array(readFileSync(full)) });
		}
	};
	walk(root);
	return out;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export const text = (f: ProjectFile) => dec.decode(f.bytes);

/** Returns a copy of `files` with one file replaced, added (`bytes` given) or removed (`undefined`). */
export function withFile(files: ProjectFile[], path: string, content: string | Uint8Array | undefined): ProjectFile[] {
	const rest = files.filter((f) => f.path !== path);
	if (content === undefined) return rest;
	return [...rest, { path, bytes: typeof content === "string" ? enc.encode(content) : content }];
}

/** Returns a copy of `files` with one JSON file's parsed value changed by `edit`. */
export function editJson(files: ProjectFile[], path: string, edit: (v: Record<string, unknown>) => void): ProjectFile[] {
	const file = files.find((f) => f.path === path);
	if (!file) throw new Error(`no fixture file ${path}`);
	const value = JSON.parse(text(file)) as Record<string, unknown>;
	edit(value);
	return withFile(files, path, JSON.stringify(value, null, "\t") + "\n");
}

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
