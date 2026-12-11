import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { exportZip, importZip, listProjects, newProjectFolder, removeProject } from "../src/index.js";
import { FakeDir, FakeFile } from "./fake-fs.js";

const marker = JSON.stringify({ type: "project", format: "lorebat", name: "Test" });

const zipOf = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([p, t]) => [p, strToU8(t)])));

const unzipped = (zip: Uint8Array) => Object.fromEntries(Object.entries(unzipSync(zip)).map(([p, b]) => [p, strFromU8(b)]));

describe("projects in the browser", () => {
	const files = { "project.json": marker, "README.md": "mine", ".git/refs/heads/main": "abc", "articles/a.md": "# A\n", "notes/deep/er.txt": "x" };

	it("imports and exports every file, including those the format ignores", async () => {
		const projects = new FakeDir();
		const { dir } = await importZip(projects.handle, zipOf(files));
		const out = unzipped(await exportZip(dir, "World"));
		expect(out).toEqual(Object.fromEntries(Object.entries(files).map(([p, t]) => [`World/${p}`, t])));
	});

	it("imports a zipped folder, without what macOS adds", async () => {
		const projects = new FakeDir();
		const { dir } = await importZip(projects.handle, zipOf({ "World/project.json": marker, "__MACOSX/World/._project.json": "junk" }));
		expect(unzipped(await exportZip(dir, "w"))).toEqual({ "w/project.json": marker });
	});

	it("always makes a new project", async () => {
		const projects = new FakeDir();
		const zip = zipOf({ "project.json": marker });
		const first = await importZip(projects.handle, zip);
		const second = await importZip(projects.handle, zip);
		expect(second.id).not.toBe(first.id);
		expect(projects.children.size).toBe(2);
	});

	it.each([
		["something that isn't a zip", strToU8("hello")],
		["no project.json", zipOf({ "a.txt": "a" })],
		["two top folders", zipOf({ "a/project.json": marker, "b/x": "x" })],
		["another tool's project.json", zipOf({ "project.json": "{}" })],
		["a path out of the folder", zipOf({ "project.json": marker, "../x": "x" })],
		["an absolute path", zipOf({ "project.json": marker, "/x": "x" })],
	])("refuses %s and leaves nothing", async (_, zip) => {
		const projects = new FakeDir();
		await expect(importZip(projects.handle, zip)).rejects.toThrow();
		expect(projects.children.size).toBe(0);
	});

	it("leaves nothing if writing fails", async () => {
		const projects = new FakeDir();
		projects.failWrites = true;
		await expect(importZip(projects.handle, zipOf({ "project.json": marker }))).rejects.toThrow("disk full");
		expect(projects.children.size).toBe(0);
	});

	it("lists projects by their own names, and removes them", async () => {
		const projects = new FakeDir();
		const { id } = await importZip(projects.handle, zipOf({ "project.json": marker }));
		const empty = await newProjectFolder(projects.handle);
		projects.children.set("stray", new FakeFile(projects));
		expect((await listProjects(projects.handle)).map((p) => [p.id, p.name])).toEqual([
			[empty.id, null],
			[id, "Test"],
		]);
		await removeProject(projects.handle, id);
		expect((await listProjects(projects.handle)).map((p) => p.id)).toEqual([empty.id]);
	});
});
