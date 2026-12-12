// Small form controls for the editor panels, built with h(). No framework: each control
// reports through a callback and the panel decides when to commit.
import { h } from "../dom.js";
import { addIcon, closeIcon, moveDownIcon, moveUpIcon } from "../icons.js";

/** A labelled row. */
/**
 * A labelled row. A text label wraps the controls in a <label>; a node label (a help button) makes
 * the row a group named by it, so clicking the name opens its help rather than focusing the input.
 */
export function field(label: string | Node, ...controls: (Node | string | null | false)[]): HTMLElement {
	if (typeof label === "string") return h("label", { class: "field" }, h("span", { class: "field-label" }, label), h("span", { class: "field-controls" }, ...controls));
	const id = `field-${++fieldIds}`;
	return h("div", { class: "field", role: "group", "aria-labelledby": id }, h("span", { class: "field-label", id }, label), h("span", { class: "field-controls" }, ...controls));
}
let fieldIds = 0;

export function textInput(value: string, onInput: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
	const el = h("input", { type: "text", value, ...attrs });
	el.addEventListener("input", () => onInput(el.value));
	return el;
}

/**
 * A whole-number input. `onValue` gets the number when the text is one, and the input is marked
 * invalid otherwise.
 */
export function intInput(value: number | string, onValue: (v: number) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
	const el = h("input", { type: "text", inputMode: "numeric", class: "int", value: String(value), ...attrs });
	el.addEventListener("input", () => {
		const n = parseInt0(el.value);
		el.classList.toggle("invalid", n === null);
		if (n !== null) onValue(n);
	});
	return el;
}

/** The integer a text holds, or null. Accepts a leading minus sign (or the − sign). */
export function parseInt0(text: string): number | null {
	const t = text.trim().replace(/^−/, "-");
	if (!/^-?\d+$/.test(t)) return null;
	const n = Number(t);
	return Number.isSafeInteger(n) ? n : null;
}

export function select<T extends string>(options: readonly (readonly [T, string])[], value: T, onChange: (v: T) => void, attrs: Record<string, unknown> = {}): HTMLSelectElement {
	const el = h("select", attrs, options.map(([v, label]) => h("option", { value: v, selected: v === value }, label)));
	el.addEventListener("change", () => onChange(el.value as T));
	return el;
}

export function checkbox(checked: boolean, onChange: (v: boolean) => void, title?: string): HTMLInputElement {
	const el = h("input", { type: "checkbox", checked, title });
	el.addEventListener("change", () => onChange(el.checked));
	return el;
}

export function button(label: string | Node | (Node | string)[], onClick: () => void, attrs: Record<string, unknown> = {}): HTMLButtonElement {
	return h("button", { type: "button", onclick: onClick, ...attrs }, label);
}

/**
 * A list of rows that can be added to, removed from and reordered. `row` draws one item's
 * controls; `onChange` gets the new list after a structural change (the rows edit items in place).
 */
export function listEditor<T>(opts: { items: T[]; row: (item: T, index: number) => (Node | string | null | false)[]; create: () => T; addLabel: string; onChange: (items: T[]) => void; min?: number }): HTMLElement {
	const { items, min = 0 } = opts;
	const move = (i: number, d: number) => {
		const next = [...items];
		const [it] = next.splice(i, 1);
		next.splice(i + d, 0, it!);
		opts.onChange(next);
	};
	return h(
		"div",
		{ class: "list-editor" },
		h(
			"ol",
			null,
			items.map((item, i) =>
				h(
					"li",
					null,
					...opts.row(item, i),
					h(
						"span",
						{ class: "row-tools" },
						button(moveUpIcon(), () => move(i, -1), { title: "Move up", disabled: i === 0, class: "icon" }),
						button(moveDownIcon(), () => move(i, 1), { title: "Move down", disabled: i === items.length - 1, class: "icon" }),
						button(closeIcon(), () => opts.onChange(items.filter((_, k) => k !== i)), { title: "Remove", disabled: items.length <= min, class: "icon" }),
					),
				),
			),
		),
		button([addIcon(), " ", opts.addLabel], () => opts.onChange([...items, opts.create()]), { class: "link" }),
	);
}

/** A modal with a message and one button per choice; resolves to the chosen value or null. */
export function choose<T extends string>(title: string, message: Node | string, choices: readonly (readonly [T, string, string?])[]): Promise<T | null> {
	return new Promise((resolve) => {
		const dialog = h("dialog", { class: "picker" });
		const done = (v: T | null) => {
			dialog.close();
			dialog.remove();
			resolve(v);
		};
		dialog.append(
			h("h2", null, title),
			typeof message === "string" ? h("p", null, message) : message,
			h(
				"div",
				{ class: "choices" },
				choices.map(([v, label, hint]) => h("button", { type: "button", class: "choice", onclick: () => done(v) }, h("strong", null, label), hint ? h("span", { class: "hint" }, hint) : null)),
			),
			h("div", { class: "dialog-actions" }, button("Cancel", () => done(null))),
		);
		dialog.addEventListener("cancel", () => done(null));
		document.body.appendChild(dialog);
		dialog.showModal();
	});
}
