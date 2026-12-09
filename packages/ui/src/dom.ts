// A small helper for building DOM without a framework.
type Child = Node | string | null | undefined | false | Child[];
type Attrs = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	for (const [key, value] of Object.entries(attrs ?? {})) {
		if (value === undefined || value === null || value === false) continue;
		if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
		else if (key === "class") el.className = String(value);
		else if (key in el && key !== "list") (el as unknown as Record<string, unknown>)[key] = value;
		else el.setAttribute(key, value === true ? "" : String(value));
	}
	append(el, children);
	return el;
}

function append(el: Node, children: Child[]): void {
	for (const c of children) {
		if (c === null || c === undefined || c === false) continue;
		if (Array.isArray(c)) append(el, c);
		else el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
	}
}

export function clear(el: Element, ...children: Child[]): void {
	el.replaceChildren();
	append(el, children);
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Like h(), for SVG elements: every attribute is set with setAttribute. */
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: Child[]): SVGElementTagNameMap[K] {
	const el = document.createElementNS(SVG_NS, tag);
	for (const [key, value] of Object.entries(attrs ?? {})) {
		if (value === undefined || value === null || value === false) continue;
		if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
		else el.setAttribute(key, value === true ? "" : String(value));
	}
	append(el, children);
	return el;
}
