// Links a utility shows: into the wiki, and to a viewport's own selection.
import { h } from "../dom.js";

/** A link to an entity's wiki page. */
export function wikiLink(id: string, label = "Open in the wiki"): HTMLAnchorElement {
	return h("a", { href: `#/p/${id}`, class: "button" }, label);
}

/** An action for a utility's footer that opens the entity's wiki page. */
export const wikiAction = (id: string, label = "Open in the wiki") => ({ label, href: `#/p/${id}` });
