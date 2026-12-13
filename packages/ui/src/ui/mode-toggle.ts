// The View/Edit button, in the top bar and in a utility's header: one button showing the icon of
// the mode in use, which switches to the other when pressed.
import { editorIcon, viewerIcon } from "../icons.js";

/** Draws the button for the mode in use. The label says what pressing it does. */
export function showMode(button: HTMLButtonElement, mode: "view" | "edit", label: string): void {
	button.replaceChildren(mode === "view" ? viewerIcon() : editorIcon());
	button.title = label;
	button.setAttribute("aria-label", label);
}
