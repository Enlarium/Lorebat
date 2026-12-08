// The body editor: Markdown source beside a live preview (docs/design/wiki.md#the-editor).
//
// - Each link's uuid is folded to the target's display name, so the source stays readable;
//   the document itself always holds the uuid form, which is what gets saved.
// - Typing `[[` opens a search over names, aliases and titles.
// - The body is committed 1 s after typing stops, on blur, on Ctrl+S and before leaving.
//   Keystrokes stay here and never cross the engine boundary.
import { EditorState, RangeSetBuilder, StateEffect } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxHighlighting, defaultHighlightStyle } from "@codemirror/language";
import type { EngineClient } from "@lorebat/client";
import type { LinkTarget, Uuid } from "@lorebat/protocol";
import { extractLinks, formatLink } from "@lorebat/engine/links";
import { h } from "../dom.js";
import { renderMarkdown } from "./markdown.js";

const COMMIT_DELAY_MS = 1000;
const namesChanged = StateEffect.define<null>();

export interface BodyEditor {
	element: HTMLElement;
	/** Commits now if there are uncommitted changes. */
	flush(): Promise<void>;
	destroy(): Promise<void>;
	focus(): void;
}

export function createEditor(client: EngineClient, article: Uuid, initial: string, known: Record<Uuid, LinkTarget>): BodyEditor {
	const names: Record<Uuid, LinkTarget> = { ...known };
	const asking = new Set<Uuid>();
	let committed = initial;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let previewTimer: ReturnType<typeof setTimeout> | undefined;
	let commitChain: Promise<void> = Promise.resolve();

	const preview = h("div", { class: "body preview" });
	const source = h("div", { class: "source" });
	const status = h("span", { class: "editor-status" }, "Saved");
	const element = h("div", { class: "editor" }, h("div", { class: "editor-panes" }, source, preview), h("div", { class: "editor-foot" }, status, " · Markdown. Type [[ to link a page. Ctrl+S commits."));

	const commit = (): Promise<void> => {
		clearTimeout(timer);
		timer = undefined;
		const body = view.state.doc.toString();
		if (body === committed) return commitChain;
		commitChain = commitChain.then(async () => {
			const result = await client.command("article.setBody", { article, body });
			if (result.status === "committed") {
				committed = body;
				status.textContent = "Committed";
			} else {
				status.textContent = "Not committed";
			}
		});
		return commitChain;
	};

	const resolveUnknown = (text: string) => {
		const missing = [...new Set(extractLinks(text).map((l) => l.uuid))].filter((u) => !(u in names) && !asking.has(u));
		if (missing.length === 0) return;
		missing.forEach((u) => asking.add(u));
		void client.query("links.resolve", { ids: missing }).then((r) => {
			Object.assign(names, r);
			missing.forEach((u) => asking.delete(u));
			view.dispatch({ effects: namesChanged.of(null) });
			renderPreview();
		});
	};

	const renderPreview = () => {
		const text = view.state.doc.toString();
		preview.innerHTML = renderMarkdown(text, names);
		resolveUnknown(text);
	};

	const view = new EditorView({
		parent: source,
		state: EditorState.create({
			doc: initial,
			extensions: [
				history(),
				keymap.of([
					{
						key: "Mod-s",
						preventDefault: true,
						run: () => {
							void commit();
							return true;
						},
					},
					...defaultKeymap,
					...historyKeymap,
				]),
				markdown(),
				syntaxHighlighting(defaultHighlightStyle),
				EditorView.lineWrapping,
				foldedLinks(names),
				autocompletion({ override: [linkCompletion(client, names)], activateOnTyping: true }),
				EditorView.updateListener.of((u: ViewUpdate) => {
					if (u.docChanged) {
						status.textContent = "Editing…";
						clearTimeout(timer);
						timer = setTimeout(() => void commit(), COMMIT_DELAY_MS);
						clearTimeout(previewTimer);
						previewTimer = setTimeout(renderPreview, 120);
					}
					if (u.focusChanged && !u.view.hasFocus) void commit();
				}),
			],
		}),
	});
	renderPreview();

	return {
		element,
		flush: commit,
		focus: () => view.focus(),
		async destroy() {
			await commit();
			clearTimeout(previewTimer);
			view.destroy();
		},
	};
}

// ---------------------------------------------------------------------------
// Folding uuids to names

class NameWidget extends WidgetType {
	constructor(
		readonly text: string,
		readonly kind: string,
	) {
		super();
	}
	override eq(other: NameWidget): boolean {
		return other.text === this.text && other.kind === this.kind;
	}
	toDOM(): HTMLElement {
		return h("span", { class: `cm-elink ${this.kind}`, title: "Entity link" }, this.text);
	}
}

function foldedLinks(names: Record<Uuid, LinkTarget>) {
	const build = (view: EditorView): DecorationSet => {
		const b = new RangeSetBuilder<Decoration>();
		const text = view.state.doc.toString();
		for (const link of extractLinks(text)) {
			const t = names[link.uuid];
			const name = !t ? "…" : t.kind === "missing" ? `missing ${link.uuid.slice(0, 8)}` : t.name;
			// Fold just the uuid; the brackets and the label stay editable text.
			b.add(link.start + 2, link.start + 38, Decoration.replace({ widget: new NameWidget(name, t?.kind ?? "pending") }));
		}
		return b.finish();
	};
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = build(view);
			}
			update(u: ViewUpdate) {
				if (u.docChanged || u.transactions.some((t) => t.effects.some((e) => e.is(namesChanged)))) this.decorations = build(u.view);
			}
		},
		{
			decorations: (v) => v.decorations,
			provide: (plugin) => EditorView.atomicRanges.of((view) => view.plugin(plugin)?.decorations ?? Decoration.none),
		},
	);
}

// ---------------------------------------------------------------------------
// Link autocomplete

function linkCompletion(client: EngineClient, names: Record<Uuid, LinkTarget>) {
	return async (ctx: CompletionContext): Promise<CompletionResult | null> => {
		const before = ctx.matchBefore(/\[\[[^[\]|\n]*$/);
		if (!before) return null;
		const typed = before.text.slice(2);
		if (/^[0-9a-f-]{36}$/.test(typed)) return null;
		const from = before.from;
		// Consume a closing "]]" that's already there, as editors auto-close brackets.
		const after = ctx.state.sliceDoc(ctx.pos, ctx.pos + 2);
		const to = after === "]]" ? ctx.pos + 2 : ctx.pos;
		const hits = typed.trim() === "" ? [] : await client.query("search", { text: typed, limit: 20 });
		if (ctx.aborted) return null;
		const insert = (view: EditorView, uuid: Uuid, label: string | null) => {
			const text = formatLink(uuid, label);
			view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
		};
		const options: Completion[] = hits
			.filter((x) => x.match !== "body")
			.map((hit) => {
				const title = hit.page.title;
				// A label when the typed text names the page differently ("the Vale" → The Vale).
				const named = [title, hit.match === "alias" ? hit.detail : undefined].some((n) => n && n.toLowerCase() === typed.trim().toLowerCase());
				const label = named && typed.trim() !== title ? typed.trim() : null;
				const target = hit.page.article ?? hit.page.id;
				const uuid = hit.page.type === "article" ? target : hit.page.id;
				return {
					label: title,
					detail: hit.page.type + (hit.match === "alias" ? ` · ${hit.detail}` : ""),
					apply: (view: EditorView) => {
						names[uuid] = { kind: "page", type: hit.page.type, name: title, page: hit.page.id };
						insert(view, uuid, label);
					},
				};
			});
		if (typed.trim() !== "") {
			options.push({
				label: `Create article “${typed.trim()}”`,
				detail: "new generic article",
				boost: -99,
				apply: (view: EditorView) => {
					void client.command("article.create", { title: typed.trim() }).then((r) => {
						if (r.status !== "committed") return;
						const id = r.created[0]!;
						names[id] = { kind: "page", type: "article", name: typed.trim(), page: id };
						insert(view, id, null);
					});
				},
			});
		}
		return { from, to, options, filter: false };
	};
}
