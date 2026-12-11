// The start screen: pick a project folder, then show it in the app shell.
// Draft: one project at a time; the engine, client and adapter are already per project.
import "./style.css";
import { NotAProjectError } from "@lorebat/storage-fsa";
import { EngineRequestError } from "@lorebat/client";
import { clear, h } from "./dom.js";
import { watchErrors } from "./errors.js";
import { feedbackLinks } from "./feedback.js";
import { lastFolder, openProject, rememberFolder, type OpenProject } from "./project.js";
import { App } from "./shell.js";

const root = document.getElementById("app")!;

async function start(dir: FileSystemDirectoryHandle, create?: { name: string }): Promise<void> {
	if ((await dir.queryPermission({ mode: "readwrite" })) !== "granted" && (await dir.requestPermission({ mode: "readwrite" })) !== "granted") {
		return showStart("Lorebat needs permission to read and write this folder.");
	}
	clear(root, h("p", { class: "loading" }, "Opening…"));
	let app: App | null = null;
	let project: OpenProject | undefined;
	try {
		project = await openProject(
			dir,
			{
				onState: (s, d) => app?.setSaveState(s, d),
				onExternalChange: () => app?.externalChange(),
			},
			create,
		);
		await rememberFolder(dir);
		app = new App(root, project, (reload) => (reload ? void start(dir) : void showStart()));
		if (project.summary.misplaced.length > 0) console.warn("Misplaced files:", project.summary.misplaced);
		await app.start();
	} catch (e) {
		await project?.close();
		showStart(describe(e));
	}
}

function describe(e: unknown): string {
	if (e instanceof NotAProjectError) return e.message;
	if (e instanceof EngineRequestError) {
		if (e.error.code === "invalidProject") return `This project can't be opened:\n${e.error.message}`;
		if (e.error.code === "unsupportedVersion") return `This version of Lorebat can't read this project:\n${e.error.message}`;
		return e.error.message;
	}
	return e instanceof Error ? e.message : String(e);
}

async function showStart(error?: string): Promise<void> {
	location.hash = "";
	document.title = "Lorebat";
	const feedback = feedbackLinks();
	feedback.update("start");
	if (!("showDirectoryPicker" in window)) {
		clear(root, h("div", { class: "start" }, h("h1", null, "Lorebat"), h("p", { class: "error" }, "Lorebat needs the File System Access API. Use a Chromium-based browser."), feedback.element));
		return;
	}
	const last = await lastFolder();
	clear(
		root,
		h(
			"div",
			{ class: "start" },
			h("h1", null, "Lorebat"),
			h("p", null, "A worldbuilding wiki"),
			error && h("pre", { class: "error" }, error),
			h(
				"div",
				{ class: "start-actions" },
				h(
					"button",
					{
						type: "button",
						class: "primary",
						onclick: async () => {
							const dir = await window.showDirectoryPicker({ mode: "readwrite", id: "lorebat" }).catch(() => null);
							if (dir) await start(dir);
						},
					},
					"Open project folder…",
				),
				h(
					"button",
					{
						type: "button",
						onclick: async () => {
							const name = window.prompt("Name of the new project:", "My world");
							if (!name?.trim()) return;
							const dir = await window.showDirectoryPicker({ mode: "readwrite", id: "lorebat" }).catch(() => null);
							if (dir) await start(dir, { name: name.trim() });
						},
					},
					"New project in a folder…",
				),
				last && h("button", { type: "button", onclick: () => void start(last) }, `Reopen “${last.name}”`),
			),
			feedback.element,
		),
	);
}

watchErrors();
void showStart();
