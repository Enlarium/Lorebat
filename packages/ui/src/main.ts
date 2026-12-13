// The start screen: pick a project folder, then show it in the app shell. Browsers that can't
// open a folder keep projects in their own storage instead (browser-start.ts).
// Draft: one project at a time; the engine, client and adapter are already per project.
import "./style.css";
import { NotAProjectError } from "@lorebat/storage-fsa";
import { EngineRequestError } from "@lorebat/client";
import { browserStart } from "./browser-start.js";
import { clear, h } from "./dom.js";
import { watchErrors } from "./errors.js";
import { feedbackLinks } from "./feedback.js";
import { lastFolder, openProject, rememberFolder, type OpenProject } from "./project.js";
import { App } from "./shell.js";
import { initTheme, themeToggle } from "./theme.js";

const root = document.getElementById("app")!;

interface StartOptions {
	create?: { name: string } | undefined;
	/** Set for a project kept in the browser; `discard` removes one that couldn't be created. */
	browser?: { discard?: (() => Promise<void>) | undefined } | undefined;
}

async function start(dir: FileSystemDirectoryHandle, { create, browser }: StartOptions = {}): Promise<void> {
	const back = (error?: string) => void (browser ? showBrowser(error) : showStart(error));
	// Only a picked folder needs permission, and only Chromium has these methods.
	if (!browser && "queryPermission" in dir && (await dir.queryPermission({ mode: "readwrite" })) !== "granted" && (await dir.requestPermission({ mode: "readwrite" })) !== "granted") {
		return back("Lorebat needs permission to read and write this folder.");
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
			{ create, browser: browser !== undefined },
		);
		if (!browser) await rememberFolder(dir);
		app = new App(root, project, (reload) => (reload ? void start(dir, { browser }) : back()));
		if (project.summary.misplaced.length > 0) console.warn("Misplaced files:", project.summary.misplaced);
		await app.start();
	} catch (e) {
		await project?.close();
		if (create && !project) await browser?.discard?.().catch((e: unknown) => console.error("removing the new project", e));
		back(describe(e));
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

/** The parts every start screen shares. */
function startScreen(error: string | undefined, ...content: (Node | false | undefined)[]): void {
	location.hash = "";
	document.title = "Lorebat";
	const feedback = feedbackLinks();
	feedback.update("start");
	clear(
		root,
		h("div", { class: "start" }, h("h1", null, "Lorebat"), h("p", null, "A worldbuilding wiki"), error && h("pre", { class: "error" }, error), content.filter((c) => !!c), feedback.element),
		themeToggle("start-corner"),
	);
}

const canPickFolders = (): boolean => "showDirectoryPicker" in window;

async function showBrowser(error?: string): Promise<void> {
	const content = await browserStart({
		open: (dir, create) => start(dir, { create: create && { name: create.name }, browser: { discard: create?.discard } }),
		refresh: (e) => void showBrowser(e),
	});
	// A way back, for those who came here by choice.
	const back = canPickFolders() && h("button", { type: "button", class: "link", onclick: () => void showStart() }, "Use a folder on this computer instead");
	startScreen(error, ...content, back);
}

async function showStart(error?: string): Promise<void> {
	if (!canPickFolders()) return showBrowser(error);
	const last = await lastFolder();
	startScreen(
		error,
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
						if (dir) await start(dir, { create: { name: name.trim() } });
					},
				},
				"New project in a folder…",
			),
			last && h("button", { type: "button", onclick: () => void start(last) }, `Reopen “${last.name}”`),
		),
		// Pickers can exist and still be blocked by a setting or policy.
		h("button", { type: "button", class: "link", onclick: () => void showBrowser() }, "Keep a project in this browser instead"),
	);
}

initTheme();
watchErrors();
void showStart();
