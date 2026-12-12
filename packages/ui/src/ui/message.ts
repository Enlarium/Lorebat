// Short messages a utility shows: notes, validity problems and the loading and empty states.
import { h } from "../dom.js";

/** A quiet line of explanation. */
export const note = (text: string | Node, ...more: (string | Node)[]): HTMLElement => h("p", { class: "hint" }, text, ...more);

/** A line that says why a value can't be used; empty text hides it. */
export function validity(text = ""): HTMLElement {
	const el = h("p", { class: "hint validity", role: "status" }, text);
	el.hidden = text === "";
	return el;
}

/** Sets a validity line's text, hiding it when empty. */
export function setValidity(el: HTMLElement, text: string): void {
	el.textContent = text;
	el.hidden = text === "";
}

export const loading = (what = ""): HTMLElement => note(`Loading${what ? ` ${what}` : ""}…`);

/** What shows when nothing is selected, and how to select something. */
export const empty = (text: string): HTMLElement => note(text);
