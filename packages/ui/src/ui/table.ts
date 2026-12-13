// A read-only table of labelled values: a definition list, one row per fact.
import { h } from "../dom.js";

export type FactRow = [label: string | Node, value: string | Node | null | undefined];

/** Rows with no value are left out. */
export function facts(rows: FactRow[], attrs: Record<string, unknown> = {}): HTMLElement {
	return h(
		"dl",
		{ class: "facts", ...attrs },
		rows.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([label, value]) => [h("dt", null, label), h("dd", null, value)]),
	);
}
