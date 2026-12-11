// The start screen's list of projects kept in the browser, for browsers that can't open a
// folder (docs/app/storage.md#projects-in-the-browser).
import { browserStorage, importZip, listProjects, newProjectFolder, removeProject, type BrowserProject } from "@lorebat/storage-fsa";
import { h } from "./dom.js";
import { downloadProject } from "./download.js";
import { claimFolder } from "./project.js";

export interface BrowserStartActions {
	/** Opens a project. For a new one, `discard` removes its folder if it can't be created. */
	open(dir: FileSystemDirectoryHandle, create?: { name: string; discard: () => Promise<void> }): Promise<void>;
	/** Shows the list again, with an error if something failed. */
	refresh(error?: string): void;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Asks the browser not to evict the data. It may prompt the user, so nothing waits for it. */
function persist(): void {
	void navigator.storage.persist?.().catch(() => {});
}

export async function browserStart(actions: BrowserStartActions): Promise<Node[]> {
	const storage = await browserStorage();
	if ("unsupported" in storage) return [h("p", { class: "error" }, `Lorebat can't keep projects in this browser. ${storage.unsupported}`)];
	const { projects } = storage;

	/** Runs a button's action, showing what went wrong. */
	const attempt = (action: () => Promise<void>) => () => void action().catch((e: unknown) => actions.refresh(message(e)));

	const remove = async (p: BrowserProject) => {
		if (!window.confirm(`Delete “${p.name ?? "this unreadable project"}” from this browser? This can't be undone.`)) return;
		// Not while another tab has it open.
		const release = await claimFolder(p.dir);
		try {
			await removeProject(projects, p.id);
		} finally {
			release();
		}
		actions.refresh();
	};

	const row = (p: BrowserProject) =>
		h(
			"li",
			null,
			h("span", { class: "browser-project-name" }, p.name ?? "Unreadable project"),
			h("button", { type: "button", onclick: attempt(() => actions.open(p.dir)) }, "Open"),
			h("button", { type: "button", onclick: attempt(() => downloadProject(p.dir, p.name ?? "project")) }, "Download"),
			h("button", { type: "button", onclick: attempt(() => remove(p)) }, "Delete"),
		);

	const file = h("input", { type: "file", accept: ".zip,application/zip", hidden: true });
	file.addEventListener(
		"change",
		attempt(async () => {
			const chosen = file.files?.[0];
			if (!chosen) return;
			const { dir } = await importZip(projects, new Uint8Array(await chosen.arrayBuffer()));
			persist();
			await actions.open(dir);
		}),
	);

	const create = async () => {
		const name = window.prompt("Name of the new project:", "My world")?.trim();
		if (!name) return;
		const { id, dir } = await newProjectFolder(projects);
		persist();
		await actions.open(dir, { name, discard: () => removeProject(projects, id) });
	};

	const list = await listProjects(projects);
	return [
		h(
			"p",
			{ class: "browser-notice" },
			"These projects are saved only in this browser. Clearing site data deletes them, and Safari may do so after 7 days of use without a visit here. Download them regularly.",
		),
		list.length > 0 ? h("ul", { class: "browser-projects" }, list.map(row)) : h("p", null, "No projects yet."),
		h(
			"div",
			{ class: "start-actions" },
			h("button", { type: "button", class: "primary", onclick: attempt(create) }, "New project"),
			h("button", { type: "button", onclick: () => file.click() }, "Import a zip…"),
			file,
		),
	];
}
