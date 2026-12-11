// The body editor: Markdown source beside a live preview (docs/wiki/editor.md#the-editor).
//
// - Each link's uuid is folded to the target's display name, so the source stays readable;
//   the document itself always holds the uuid form, which is what gets saved.
// - Typing `[[` opens a search over names, aliases and titles.
// - A live value is shown whole as its path (astronomy.Sun.mass). Typing the path after `[[`
//   completes it step by step; closing a typed path with `]]` writes the reference too.
// - The body is committed 1 s after typing stops, on blur, on Ctrl+S and before leaving.
//   Keystrokes stay here and never cross the engine boundary.
import { EditorState, RangeSetBuilder, StateEffect } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { autocompletion, startCompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxHighlighting, defaultHighlightStyle } from "@codemirror/language";
import type { EngineClient } from "@lorebat/client";
import type { LinkTarget, Uuid, ValueTarget } from "@lorebat/protocol";
import { extractLinks, formatLink, formatValue, valueRef, valueRefs } from "@lorebat/engine/links";
import { h } from "../dom.js";
import { offerText, reportError } from "../errors.js";
import { createCommitter } from "./committer.js";
import { renderMarkdown } from "./markdown.js";
import { completePath, matchPath } from "./value-paths.js";

const COMMIT_DELAY_MS = 1000;
const namesChanged = StateEffect.define<null>();

export interface BodyEditor {
	element: HTMLElement;
	/** Commits now if there are uncommitted changes. False if that failed. */
	flush(): Promise<boolean>;
	/** Commits and closes. Text that can't be committed is offered for copying. */
	destroy(): Promise<void>;
	focus(): void;
	/** Takes the page's newest names and values, which move with the project. */
	refresh(links: Record<Uuid, LinkTarget>, values: Record<string, ValueTarget>): void;
}

export function createEditor(client: EngineClient, article: Uuid, title: string, initial: string, known: Record<Uuid, LinkTarget>, knownValues: Record<string, ValueTarget>): BodyEditor {
	const names: Record<Uuid, LinkTarget> = { ...known };
	const values: Record<string, ValueTarget> = { ...knownValues };
	const asking = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	let previewTimer: ReturnType<typeof setTimeout> | undefined;

	const preview = h("div", { class: "body preview" });
	const source = h("div", { class: "source" });
	const status = h("span", { class: "editor-status" }, "Saved");
	const element = h("div", { class: "editor" }, h("div", { class: "editor-panes" }, source, preview), h("div", { class: "editor-foot" }, status, " · Markdown. Type [[ to link a page, or a path such as astronomy. or calendar. for a live value. Ctrl+S commits."));

	const committer = createCommitter(
		initial,
		() => view.state.doc.toString(),
		async (body) => {
			const result = await client.command("article.setBody", { article, body });
			if (result.status !== "committed") throw new Error(result.status === "rejected" ? result.explanation : result.prompt.message);
		},
		(error) => {
			status.textContent = error === undefined ? "Committed" : "Not committed";
			if (error !== undefined) reportError("The article text wasn't committed", error);
		},
	);
	const commit = (): Promise<boolean> => {
		clearTimeout(timer);
		timer = undefined;
		return committer.commit();
	};

	const redraw = () => {
		view.dispatch({ effects: namesChanged.of(null) });
		renderPreview();
	};

	const resolveUnknown = (text: string) => {
		const missing = [...new Set(extractLinks(text).filter((l) => l.field === null).map((l) => l.uuid))].filter((u) => !(u in names) && !asking.has(u));
		if (missing.length > 0) {
			missing.forEach((u) => asking.add(u));
			void client.query("links.resolve", { ids: missing }).then((r) => {
				Object.assign(names, r);
				missing.forEach((u) => asking.delete(u));
				redraw();
			});
		}
		const refs = valueRefs(text).filter((r) => !(r in values) && !asking.has(r));
		if (refs.length > 0) {
			refs.forEach((r) => asking.add(r));
			void client.query("values.resolve", { refs }).then((r) => {
				Object.assign(values, r);
				refs.forEach((x) => asking.delete(x));
				redraw();
			});
		}
	};

	const renderPreview = () => {
		const text = view.state.doc.toString();
		preview.innerHTML = renderMarkdown(text, names, values);
		resolveUnknown(text);
	};

	/** Writes the reference over each typed `[[path]]` that names one value, outside code. */
	const convertPaths = async () => {
		const typed = /\[\[(?:astronomy|calendar|people|events)\.[^[\]|\n]+\]\]/i;
		if (!typed.test(view.state.doc.toString())) return;
		const catalog = await client.query("values.catalog", {});
		const text = view.state.doc.toString();
		const changes: { from: number; to: number; insert: string }[] = [];
		for (const m of text.matchAll(new RegExp(typed, "gi"))) {
			const ref = matchPath(m[0].slice(2, -2), catalog);
			if (!ref) continue;
			const insert = formatValue(ref.uuid, ref.field);
			const from = m.index, to = from + m[0].length;
			// Only where the reference would be read as one: not in code, nor escaped, nor after a
			// backtick still waiting for the one that makes it code.
			const open = (text.slice(text.lastIndexOf("\n", from) + 1, from).split("`").length - 1) % 2 === 1;
			if (!open && extractLinks(text.slice(0, from) + insert + text.slice(to)).some((l) => l.start === from)) changes.push({ from, to, insert });
		}
		if (changes.length > 0) view.dispatch({ changes });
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
				foldedLinks(names, values),
				autocompletion({ override: [linkCompletion(client, names)], activateOnTyping: true }),
				EditorView.updateListener.of((u: ViewUpdate) => {
					if (u.docChanged) {
						status.textContent = "Editing…";
						clearTimeout(timer);
						timer = setTimeout(() => void commit(), COMMIT_DELAY_MS);
						clearTimeout(previewTimer);
						previewTimer = setTimeout(renderPreview, 120);
						// After this update: a view can't be changed from inside its own.
						queueMicrotask(() => void convertPaths());
					}
					if (u.focusChanged && !u.view.hasFocus) void commit();
				}),
			],
		}),
	});
	renderPreview();

	// Closing the tab can come before the commit delay has run out.
	const onBeforeUnload = (e: BeforeUnloadEvent) => {
		if (!committer.pending()) return;
		e.preventDefault();
		void commit();
	};
	window.addEventListener("beforeunload", onBeforeUnload);

	return {
		element,
		flush: commit,
		focus: () => view.focus(),
		refresh(links, next) {
			Object.assign(names, links);
			Object.assign(values, next);
			redraw();
		},
		async destroy() {
			if (!(await commit())) offerText(`Unsent text of “${title}”`, view.state.doc.toString());
			window.removeEventListener("beforeunload", onBeforeUnload);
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
		return h("span", { class: `cm-elink ${this.kind}`, title: this.kind === "value" ? "Live value" : "Entity link" }, this.text);
	}
}

function foldedLinks(names: Record<Uuid, LinkTarget>, values: Record<string, ValueTarget>) {
	const build = (view: EditorView): DecorationSet => {
		const b = new RangeSetBuilder<Decoration>();
		const text = view.state.doc.toString();
		for (const link of extractLinks(text)) {
			if (link.field !== null) {
				// A live value folds whole, into its path.
				const v = values[valueRef(link.uuid, link.field)];
				const path = !v ? "…" : (v.path ?? `missing ${link.uuid.slice(0, 8)}.${link.field}`);
				b.add(link.start, link.end, Decoration.replace({ widget: new NameWidget(path, !v ? "pending" : v.text === null ? "missing" : "value") }));
				continue;
			}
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
		const [hits, catalog] = typed.trim() === "" ? [[], []] : await Promise.all([client.query("search", { text: typed, limit: 20 }), client.query("values.catalog", {})]);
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
		const paths = completePath(typed, catalog);
		options.unshift(
			...paths.map((p): Completion => ({
				label: p.path,
				detail: p.detail,
				apply: (view: EditorView) => {
					const text = p.kind === "value" ? formatValue(p.uuid, p.field) : `[[${p.path}`;
					view.dispatch({ changes: { from, to: p.kind === "value" ? to : ctx.pos, insert: text }, selection: { anchor: from + text.length } });
					if (p.kind === "step") startCompletion(view);
				},
			})),
		);
		// A path being typed is no title for a new article.
		if (typed.trim() !== "" && !(typed.includes(".") && paths.length > 0)) {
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
