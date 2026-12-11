import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnginePort, Notice, Request } from "@lorebat/protocol";
import { Engine } from "../../engine/src/engine.js";
import { exportZip, FsaProject, importZip, type SaveState } from "../src/index.js";
import { FakeDir } from "./fake-fs.js";

/** The real engine behind the port the adapter takes, answering asynchronously as a worker does. */
function startEngine() {
	const listeners = new Set<(n: Notice) => void>();
	const engine = new Engine((m) => {
		if ("notice" in m) listeners.forEach((l) => l(m));
	});
	let id = 0;
	const request = async (kind: Request["kind"], name: string, args: unknown) => {
		await Promise.resolve();
		const response = engine.handle({ id: ++id, kind, name, args } as Request);
		if (!response.ok) throw new Error(response.error.message);
		return response.result;
	};
	return {
		lifecycle: (name: string, args: unknown) => request("lifecycle", name, args),
		command: (name: string, args: unknown) => request("command", name, args),
		onNotice(listener: (n: Notice) => void) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	} as EnginePort & { command(name: string, args: unknown): Promise<unknown> };
}

let window_: EventTarget;
const opened: FsaProject[] = [];

beforeEach(() => {
	window_ = new EventTarget();
	vi.stubGlobal("window", window_);
	vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	opened.splice(0).forEach((p) => p.detach());
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

async function create(dir = new FakeDir()) {
	const client = startEngine();
	const states: SaveState[] = [];
	const { project } = await FsaProject.create(dir.handle, "Test", client, { onState: (s) => states.push(s) });
	opened.push(project);
	const edit = (title: string) => client.command("article.create", { title });
	return { dir, client, project, states, edit };
}

const warnsOnLeaving = () => !window_.dispatchEvent(new Event("beforeunload", { cancelable: true }));

const articles = async (dir: FakeDir) => (await dir.getDirectoryHandle("articles")).children.size;

describe("creating", () => {
	it("writes a project that opens again", async () => {
		const { dir, project } = await create();
		expect(project.saveState).toBe("saved");
		const again = await FsaProject.open(dir.handle, startEngine());
		opened.push(again.project);
		expect(again.summary.projectName).toBe("Test");
	});

	it.each(["project.json", "settings.json", "view.json", "timeline.json", "wiki.json"])("refuses a folder that has %s, and writes nothing", async (name) => {
		const dir = new FakeDir();
		(await dir.getFileHandle(name, { create: true })).write("mine");
		await expect(create(dir)).rejects.toThrow(name);
		expect([...dir.children.keys()]).toEqual([name]);
		expect(new TextDecoder().decode((await dir.getFileHandle(name)).bytes)).toBe("mine");
	});

	it("refuses a folder with a folder where a root file goes", async () => {
		const dir = new FakeDir();
		await dir.getDirectoryHandle("view.json", { create: true });
		await expect(create(dir)).rejects.toThrow("view.json");
	});

	it("reports an unsaved project when nothing could be written", async () => {
		const dir = new FakeDir();
		dir.failWrites = true;
		const { project } = await create(dir);
		expect(project.saveState).toBe("error");
		expect(await project.save()).toBe(false);
	});
});

describe("saving before a close", () => {
	it("writes pending edits", async () => {
		const { dir, project, edit } = await create();
		await edit("One");
		expect(warnsOnLeaving()).toBe(true);
		expect(await project.save()).toBe(true);
		expect(await articles(dir)).toBe(2);
		expect(warnsOnLeaving()).toBe(false);
	});

	it("says so when a write fails, and writes the edits once it can", async () => {
		const { dir, project, edit } = await create();
		dir.failWrites = true;
		await edit("One");
		expect(await project.save()).toBe(false);
		expect(project.saveState).toBe("error");
		expect(warnsOnLeaving()).toBe(true);
		// No empty files are left behind.
		expect(await articles(dir)).toBe(1);
		expect(await project.checkExternal()).toBe(false);
		dir.failWrites = false;
		expect(await project.save()).toBe(true);
		expect(await articles(dir)).toBe(2);
	});

	it("says so when saving is paused with unsaved edits", async () => {
		const { dir, project, edit } = await create();
		(await dir.getFileHandle("view.json")).write("changed outside");
		expect(await project.checkExternal()).toBe(true);
		await edit("One");
		expect(await project.save()).toBe(false);
		expect(await articles(dir)).toBe(1);
	});

	it("has nothing to say when saving is paused but nothing was edited", async () => {
		const { dir, project } = await create();
		(await dir.getFileHandle("view.json")).write("changed outside");
		await project.checkExternal();
		expect(await project.save()).toBe(true);
		expect(warnsOnLeaving()).toBe(false);
	});
});

describe("external changes", () => {
	it.each([true, false])("returns to saved after overwriting (edited: %s)", async (edited) => {
		const { dir, project, edit } = await create();
		(await dir.getFileHandle("view.json")).write("changed outside");
		await project.checkExternal();
		if (edited) await edit("One");
		await project.resolveConflict("overwrite");
		expect(project.saveState).toBe("saved");
		expect(await project.save()).toBe(true);
	});

	it("doesn't take its own half-written batch for one", async () => {
		const { dir, project, edit } = await create();
		await edit("One");
		let check: Promise<boolean> | undefined;
		// A focus check arriving as each file lands.
		dir.afterWrite = async () => {
			check ??= project.checkExternal();
			await new Promise((resolve) => setTimeout(resolve, 0));
		};
		expect(await project.save()).toBe(true);
		expect(await check).toBe(false);
		expect(project.saveState).toBe("saved");
	});
});

describe("zipping", () => {
	it("gives a project that imports and opens again", async () => {
		const { dir, project, edit } = await create();
		await edit("Kept");
		await project.flush();
		const projects = new FakeDir();
		const imported = await importZip(projects.handle, await exportZip(dir.handle, "Test"));
		const again = await FsaProject.open(imported.dir, startEngine());
		opened.push(again.project);
		expect(again.summary.projectName).toBe("Test");
		expect(await articles(imported.dir as unknown as FakeDir)).toBe(await articles(dir));
	});
});
