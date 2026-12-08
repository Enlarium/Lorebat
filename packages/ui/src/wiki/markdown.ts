// Rendering bodies: GFM without raw HTML, plus entity links
// (docs/format/specification.md#markdown-dialect, #entity-links).
//
// Entity links are recognised by the engine's own grammar (`matchLinkAt`), as an inline rule
// that runs before links. Code spans, autolinks and escapes are earlier inline rules that
// consume their text first, so `[[` stays literal inside them, as the format requires.
import MarkdownIt, { type StateInline, type Token } from "markdown-it";
import type { LinkTarget, Uuid } from "@lorebat/protocol";
import { matchLinkAt } from "@lorebat/engine/links";

export interface RenderEnv {
	/** Resolved link targets. A uuid that isn't here yet is shown as pending. */
	links: Record<Uuid, LinkTarget>;
}

const md = new MarkdownIt({ html: false, linkify: true, typographer: false });

md.inline.ruler.before("link", "entity_link", (state: StateInline, silent: boolean) => {
	const link = matchLinkAt(state.src, state.pos);
	if (!link || link.end > state.posMax) return false;
	if (!silent) {
		const token = state.push("entity_link", "", 0);
		token.meta = { uuid: link.uuid, label: link.label };
	}
	state.pos = link.end;
	return true;
});

md.renderer.rules["entity_link"] = (tokens: Token[], idx: number, _opts, env) => {
	const { uuid, label } = tokens[idx]!.meta as { uuid: Uuid; label: string | null };
	const target = (env as RenderEnv | undefined)?.links?.[uuid];
	const esc = md.utils.escapeHtml;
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

// Images: absolute http(s) URLs only; anything else shows its alt text.
const defaultImage = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, idx, opts, env, self) => {
	const src = String(tokens[idx]!.attrGet("src") ?? "");
	if (!/^https?:\/\//i.test(src)) return md.utils.escapeHtml(tokens[idx]!.content);
	tokens[idx]!.attrSet("loading", "lazy");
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

export function renderMarkdown(body: string, links: Record<Uuid, LinkTarget>): string {
	return md.render(body, { links } satisfies RenderEnv);
}
