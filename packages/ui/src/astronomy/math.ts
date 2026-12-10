// Formulas as MathML, rendered from the catalog's LaTeX by Temml (docs/design/astronomy.md#field-help).
import temml from "temml";

const cache = new Map<string, string>();

/** LaTeX as MathML markup; a formula Temml can't read comes back as an error message in red. */
export function texToMathML(tex: string, display = true): string {
	const key = `${display ? "D" : "I"}${tex}`;
	let out = cache.get(key);
	if (out === undefined) {
		out = temml.renderToString(tex, { displayMode: display, throwOnError: false, annotate: true });
		cache.set(key, out);
	}
	return out;
}

/** A formula as an element, for the field help. */
export function renderTex(tex: string, display = true): HTMLElement {
	const el = document.createElement("span");
	el.className = display ? "as-math as-math-display" : "as-math";
	el.innerHTML = texToMathML(tex, display);
	return el;
}
