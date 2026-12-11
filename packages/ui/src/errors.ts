// Errors the user must hear about: a command that threw, a worker that failed, a rejection
// nothing else handled. They are listed in one box that stays until dismissed, as is text that
// couldn't be committed (docs/wiki/editor.md#the-editor).
import { EngineRequestError } from "@lorebat/client";
import { h } from "./dom.js";

const shown = new Set<string>();
let box: HTMLElement | null = null;
/** How many texts the box holds that exist nowhere else. */
let offered = 0;

const keepTab = (e: BeforeUnloadEvent) => e.preventDefault();

export function reportError(context: string, error: unknown): void {
	console.error(context, error);
	const message = `${context}: ${error instanceof Error ? error.message : String(error)}`;
	if (shown.has(message)) return;
	shown.add(message);
	add(h("p", null, message));
}

/** Shows text that is about to be discarded, so that it can be copied out. */
export function offerText(label: string, text: string): void {
	const area = h("textarea", { readOnly: true, rows: 6, "aria-label": label });
	area.value = text;
	const copy = h(
		"button",
		{
			type: "button",
			onclick: () =>
				void navigator.clipboard.writeText(text).then(
					() => (copy.textContent = "Copied"),
					// No clipboard access: leave it selected for Ctrl+C.
					() => area.select(),
				),
		},
		"Copy text",
	);
	offered++;
	window.addEventListener("beforeunload", keepTab);
	add(h("div", null, h("p", null, `${label}. Copy it before closing or reloading, or it is lost.`), area, copy));
}

function add(entry: HTMLElement): void {
	if (!box?.isConnected) {
		const dismiss = h("button", { type: "button", onclick: dismissAll }, "Dismiss");
		box = h("div", { class: "errors", role: "alert" }, dismiss);
		document.body.append(box);
	}
	box.lastElementChild!.before(entry);
}

function dismissAll(): void {
	if (offered > 0 && !window.confirm("Discard the unsent text?")) return;
	offered = 0;
	window.removeEventListener("beforeunload", keepTab);
	box?.remove();
	shown.clear();
}

/** Reports whatever no caller caught. */
export function watchErrors(): void {
	const report = (error: unknown) => {
		// Requests cut off by closing a project are expected.
		if (error instanceof EngineRequestError && error.error.code === "notOpen") return;
		reportError("Something went wrong", error);
	};
	window.addEventListener("unhandledrejection", (e) => report(e.reason));
	window.addEventListener("error", (e) => {
		if (e.error) report(e.error);
	});
}
