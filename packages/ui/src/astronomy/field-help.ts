// Field help: clicking a field's name shows what it means, the formula behind it and a source
// (docs/design/astronomy.md#field-help). The text is the kernel's catalog.
import { helpFor, type CatalogEntry, type Provenance } from "@lorebat/engine/orbits";
import { h } from "../dom.js";
import { externalLinkIcon } from "../icons.js";
import { renderTex } from "./math.js";

const PROVENANCE: Record<Provenance, string> = {
	D: "Entered",
	"Δ": "Computed",
	"Δ*": "Computed, or pinned as an input",
	O: "Optional; a default when left empty",
};

let next = 0;

/** The help card for an entry. */
export function helpCard(entry: CatalogEntry): HTMLElement {
	return h(
		"div",
		{ class: "as-help-card" },
		h("p", { class: "as-help-short" }, entry.short),
		h("p", { class: "as-help-provenance hint" }, PROVENANCE[entry.provenance]),
		entry.formula ? renderTex(entry.formula) : null,
		entry.legend ? h("p", { class: "as-help-legend hint" }, entry.legend) : null,
		entry.source ? h("a", { class: "as-help-source", href: entry.source.url, target: "_blank", rel: "noopener noreferrer" }, `${entry.source.label} `, externalLinkIcon()) : null,
	);
}

/**
 * A field's name as a button that shows its help in a popover, or plain text when the catalog has
 * nothing on it. `label` overrides the catalog's name.
 */
export function helpLabel(id: string, label?: string): HTMLElement {
	const entry = helpFor(id);
	const text = label ?? entry?.label ?? id;
	if (!entry) return h("span", { class: "field-label" }, text);
	const popId = `as-help-${++next}`;
	const pop = h("div", { id: popId, class: "as-help", popover: "auto", role: "dialog", "aria-label": text }, h("h4", null, text), helpCard(entry));
	const btn = h("button", { type: "button", class: "as-help-label", popovertarget: popId, title: `What is ${text.toLowerCase()}?` }, text);
	// Placed by the button when shown, as anchor positioning isn't everywhere yet.
	pop.addEventListener("toggle", (e) => {
		if ((e as ToggleEvent).newState !== "open") return;
		const r = btn.getBoundingClientRect();
		pop.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8))}px`;
		pop.style.top = `${Math.min(r.bottom + 4, window.innerHeight - pop.offsetHeight - 8)}px`;
	});
	return h("span", { class: "as-help-wrap" }, btn, pop);
}
