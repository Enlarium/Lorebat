// Picks an entity from a list, or names a new one to create on the spot (docs/app/utilities.md).
// It makes nothing itself: it reports the choice, and the utility creates the entity on commit.
import { h } from "../dom.js";
import { select, textInput } from "./form.js";

export type EntityChoice = { id: string } | { create: string };

const NEW = "\u0000new";

export interface EntityPickerOptions {
	options: readonly { id: string; title: string }[];
	/** The entry that offers a new one, e.g. "New person…"; absent: only existing ones can be chosen. */
	newLabel?: string;
	/** Placeholder of the name field shown for a new one. */
	newPlaceholder?: string;
	initial?: string;
	/** Called on every change with the choice, or null while nothing valid is chosen. */
	onChange(choice: EntityChoice | null): void;
}

export function entityPicker(opts: EntityPickerOptions): HTMLElement {
	let current = opts.initial ?? opts.options[0]?.id ?? (opts.newLabel ? NEW : "");
	let name = "";
	const report = () => opts.onChange(current === NEW ? (name.trim() === "" ? null : { create: name.trim() }) : current === "" ? null : { id: current });
	const nameInput = textInput("", (v) => {
		name = v;
		report();
	}, { placeholder: opts.newPlaceholder ?? "Name", "aria-label": opts.newPlaceholder ?? "Name" });
	nameInput.hidden = current !== NEW;
	const choices: (readonly [string, string])[] = opts.options.map((o) => [o.id, o.title] as const);
	if (opts.newLabel) choices.push([NEW, opts.newLabel] as const);
	const el = select(choices, current, (v) => {
		current = v;
		nameInput.hidden = v !== NEW;
		report();
	});
	queueMicrotask(report);
	return h("span", { class: "entity-picker" }, el, nameInput);
}
