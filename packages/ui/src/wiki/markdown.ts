// Rendering bodies: GFM without raw HTML, plus entity links and live values
// (docs/format/article-bodies.md#markdown-dialect and #entity-links in it).
//
// Entity links are recognised by the engine's own grammar (`matchLinkAt`), as an inline rule
// that runs before links. Code spans, autolinks and escapes are earlier inline rules that
// consume their text first, so `[[` stays literal inside them, as the format requires.
import MarkdownIt, { type StateInline, type Token } from "markdown-it";
import type { LinkTarget, Uuid, ValueTarget } from "@lorebat/protocol";
import { matchLinkAt, valueRef } from "@lorebat/engine/links";

export interface RenderEnv {
	/** Resolved link targets. A uuid that isn't here yet is shown as pending. */
	links: Record<Uuid, LinkTarget>;
	/** Live values by `<uuid>#<field>`, likewise. */
	values: Record<string, ValueTarget>;
}

const md = new MarkdownIt({ html: false, linkify: true, typographer: false });

md.inline.ruler.before("link", "entity_link", (state: StateInline, silent: boolean) => {
	const link = matchLinkAt(state.src, state.pos);
	if (!link || link.end > state.posMax) return false;
	if (!silent) {
		const token = state.push("entity_link", "", 0);
		token.meta = { uuid: link.uuid, label: link.label, field: link.field };
	}
	state.pos = link.end;
	return true;
});

md.renderer.rules["entity_link"] = (tokens: Token[], idx: number, _opts, env) => {
	const { uuid, label, field } = tokens[idx]!.meta as { uuid: Uuid; label: string | null; field: string | null };
	const esc = md.utils.escapeHtml;
	if (field !== null) return renderValue((env as RenderEnv | undefined)?.values?.[valueRef(uuid, field)]);
	const target = (env as RenderEnv | undefined)?.links?.[uuid];
	if (!target) return `<span class="elink pending">${esc(label ?? "…")}</span>`;
	switch (target.kind) {
		case "page":
			return `<a class="elink" href="#/p/${uuid === target.page ? uuid : target.page}">${esc(label ?? target.name)}</a>`;
		case "other":
			return `<span class="elink other" title="${esc(target.type)}">${esc(label ?? target.name)}</span>`;
		default:
			return `<span class="elink missing" title="No entity has this uuid: ${uuid}">${esc(label ?? uuid)}</span>`;
	}
};

/** A live value as its text, linked to the page it comes from; its path is the tooltip. */
function renderValue(v: ValueTarget | undefined): string {
	const esc = md.utils.escapeHtml;
	if (!v) return `<span class="elink pending">…</span>`;
	if (v.text === null) return `<span class="elink missing" title="No value to show">${esc(v.path ?? "missing value")}</span>`;
	const title = esc(v.path ?? "");
	return v.page === null ? `<span class="evalue" title="${title}">${esc(v.text)}</span>` : `<a class="evalue" title="${title}" href="#/p/${v.page}">${esc(v.text)}</a>`;
}

// Images: absolute http(s) URLs only; anything else shows its alt text.
const defaultImage = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, idx, opts, env, self) => {
	const src = String(tokens[idx]!.attrGet("src") ?? "");
	if (!/^https?:\/\//i.test(src)) return md.utils.escapeHtml(tokens[idx]!.content);
	tokens[idx]!.attrSet("loading", "lazy");
	tokens[idx]!.attrSet("referrerpolicy", "no-referrer");
	return defaultImage(tokens, idx, opts, env, self);
};

// External links open in a new tab.
const defaultLinkOpen = md.renderer.rules.link_open ?? ((tokens, idx, opts, _env, self) => self.renderToken(tokens, idx, opts));
md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
	const href = String(tokens[idx]!.attrGet("href") ?? "");
	if (/^https?:/i.test(href)) {
		tokens[idx]!.attrSet("target", "_blank");
		tokens[idx]!.attrSet("rel", "noopener noreferrer");
	}
	return defaultLinkOpen(tokens, idx, opts, env, self);
};

// GFM task lists: a list item whose text starts with "[ ] " or "[x] ".
md.core.ruler.after("inline", "task_lists", (state) => {
	const tokens = state.tokens;
	for (let i = 2; i < tokens.length; i++) {
		const inline = tokens[i]!;
		if (inline.type !== "inline" || tokens[i - 1]!.type !== "paragraph_open" || tokens[i - 2]!.type !== "list_item_open") continue;
		const first = inline.children?.[0];
		const m = first?.type === "text" ? /^\[([ xX])\] /.exec(first.content) : null;
		if (!first || !m) continue;
		first.content = first.content.slice(4);
		const box = new state.Token("html_inline", "", 0);
		box.content = `<input type="checkbox" disabled${m[1] === " " ? "" : " checked"}> `;
		inline.children!.unshift(box);
		tokens[i - 2]!.attrJoin("class", "task");
	}
});

export function renderMarkdown(body: string, links: Record<Uuid, LinkTarget>, values: Record<string, ValueTarget> = {}): string {
	return md.render(body, { links, values } satisfies RenderEnv);
}
