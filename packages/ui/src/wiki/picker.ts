// A modal that searches for a page.
import type { EngineClient } from "@lorebat/client";
import type { PageRef, PageType } from "@lorebat/protocol";
import { clear, h } from "../dom.js";

export function pickPage(client: EngineClient, opts: { title: string; types?: PageType[]; withoutArticle?: boolean }): Promise<PageRef | null> {
	return new Promise((resolve) => {
		const list = h("ul", { class: "picker-list" });
		const input = h("input", { type: "search", placeholder: "Search…" });
		const dialog = h("dialog", { class: "picker" }, h("h2", null, opts.title), input, list, h("form", { method: "dialog" }, h("button", null, "Cancel")));
		const done = (ref: PageRef | null) => {
			dialog.close();
			dialog.remove();
			resolve(ref);
		};
		dialog.addEventListener("cancel", () => done(null));
		const refresh = async () => {
			const refs = input.value.trim() === "" ? await client.query("article.list", { types: opts.types ?? [] }) : (await client.query("search", { text: input.value, types: opts.types ?? [], limit: 50 })).map((x) => x.page);
			const shown = refs.filter((r) => !opts.withoutArticle || r.article === null).slice(0, 50);
			clear(
				list,
				shown.length === 0 ? h("li", { class: "empty" }, "Nothing found.") : shown.map((r) => h("li", null, h("button", { type: "button", onclick: () => done(r) }, r.title, h("span", { class: "type" }, r.type)))),
			);
		};
		input.addEventListener("input", () => void refresh());
		document.body.appendChild(dialog);
		dialog.showModal();
		void refresh();
	});
}
