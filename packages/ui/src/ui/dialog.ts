// Dialogs a utility opens: confirm and prompt, in place of window.confirm and window.prompt.
// `choose` (form.ts) is the general one with any number of choices.
import { h } from "../dom.js";
import { button } from "./form.js";

function modal(build: (done: <T>(v: T) => void) => Node[], cancelValue: unknown): Promise<unknown> {
	return new Promise((resolve) => {
		const dialog = h("dialog", { class: "picker" });
		const done = <T>(v: T) => {
			dialog.close();
			dialog.remove();
			resolve(v);
		};
		dialog.append(...build(done));
		dialog.addEventListener("cancel", () => done(cancelValue));
		document.body.appendChild(dialog);
		dialog.showModal();
	});
}

/** Asks to go ahead; resolves true on the confirm button. */
export async function confirmDialog(message: string, confirmLabel = "OK"): Promise<boolean> {
	return (await modal(
		(done) => [h("p", null, message), h("div", { class: "dialog-actions" }, button(confirmLabel, () => done(true), { class: "primary" }), button("Cancel", () => done(false)))],
		false,
	)) as boolean;
}

/** Asks for a line of text; resolves to it trimmed, or null if cancelled or left empty. */
export async function promptDialog(message: string, placeholder = ""): Promise<string | null> {
	return (await modal((done) => {
		const input = h("input", { type: "text", placeholder, "aria-label": message });
		const ok = () => done(input.value.trim() === "" ? null : input.value.trim());
		input.addEventListener("keydown", (e) => e.key === "Enter" && ok());
		queueMicrotask(() => input.focus());
		return [h("p", null, message), input, h("div", { class: "dialog-actions" }, button("OK", ok, { class: "primary" }), button("Cancel", () => done(null)))];
	}, null)) as string | null;
}
