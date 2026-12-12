// The family tree viewport: docs/requirements/family-tree.md.
//
// Draft. The engine's `familyTree.at` gives each person a generation and an order; this draws
// generations as rows and order as columns, a union as a bracket under its spouses, and each parent
// link from its union or its parent down to the child. The day is the timeline's inspection cursor
// if there is one, else its current day. Routes: `#/f` and `#/f/<person>`.
import type { FamilyHolds, FamilyTree, PageRef, TimelineInfo, Uuid } from "@lorebat/protocol";
import type { OpenProject } from "../project.js";
import type { EditorEntry, Viewport } from "../shell.js";
import { clear, h, svg } from "../dom.js";
import { run } from "../commands.js";
import { field, textInput, button } from "../form.js";
import { addIcon, viewerIcon } from "../icons.js";
import { LiveQuery } from "../timeline/live.js";

const NODE_W = 132;
const NODE_H = 44;
const GAP_X = 28;
const GAP_Y = 84;
const PAD = 24;

const LIFE_LABEL: Record<FamilyTree["people"][number]["life"], string> = { alive: "", unborn: "not yet born", dead: "dead", maybe: "may not be alive" };

export interface Placement {
	x: number;
	y: number;
}

/** Pixel positions for the engine's order: rows by generation, each row centred. */
export function placePeople(people: FamilyTree["people"]): { at: Map<Uuid, Placement>; width: number; height: number } {
	const rows = new Map<number, Uuid[]>();
	for (const p of people) (rows.get(p.generation) ?? rows.set(p.generation, []).get(p.generation)!).push(p.id);
	const gens = [...rows.keys()].sort((a, b) => a - b);
	const widest = Math.max(1, ...[...rows.values()].map((r) => r.length));
	const width = PAD * 2 + widest * NODE_W + (widest - 1) * GAP_X;
	const at = new Map<Uuid, Placement>();
	gens.forEach((g, row) => {
		const ids = rows.get(g)!;
		const w = ids.length * NODE_W + (ids.length - 1) * GAP_X;
		ids.forEach((id, i) => at.set(id, { x: (width - w) / 2 + i * (NODE_W + GAP_X), y: PAD + row * (NODE_H + GAP_Y) }));
	});
	return { at, width, height: PAD * 2 + gens.length * NODE_H + Math.max(0, gens.length - 1) * GAP_Y };
}

export class FamilyTreeViewport implements Viewport {
	readonly element: HTMLElement;
	readonly toolbar: Node[];
	readonly editors: EditorEntry[] = [
		{ id: "person", label: "Person", kind: "inspector", icon: viewerIcon },
		{ id: "create", label: "Create person", kind: "editor", icon: addIcon },
	];
	readonly panel = h("div", { class: "ft-panel" });
	openEditor: string | null = "person";
	onEditorChange: (() => void) | null = null;

	private root: Uuid | null = null;
	private rootFromRoute: Uuid | null = null;
	private expanded = new Set<Uuid>();
	private showEnded = false;
	private info: TimelineInfo | null = null;
	private tree: FamilyTree | null = null;
	private people: PageRef[] = [];
	private infoLive: LiveQuery<"timeline.info"> | null = null;
	private treeLive: LiveQuery<"familyTree.at"> | null = null;

	private readonly rootSelect = h("select", { title: "Root of the tree", "aria-label": "Root of the tree" });
	private readonly endedBox = h("input", { type: "checkbox", title: "Show relationships that have ended" });
	private readonly canvas = h("div", { class: "ft-canvas" });
	private readonly note = h("p", { class: "hint ft-note", hidden: true });

	constructor(private readonly project: OpenProject) {
		this.rootSelect.addEventListener("change", () => {
			location.hash = `#/f/${this.rootSelect.value}`;
		});
		this.endedBox.addEventListener("change", () => {
			this.showEnded = this.endedBox.checked;
			this.request();
		});
		this.toolbar = [this.rootSelect, h("label", { class: "ft-ended" }, this.endedBox, " Show ended")];
		this.element = h("div", { class: "family-tree" }, this.note, this.canvas);
	}

	open(editor: string | null): void {
		this.openEditor = editor;
		this.drawPanel();
	}

	/** The Create person editor: a name, then the new person roots the tree. */
	private createForm(): HTMLElement {
		let name = "";
		const input = textInput("", (v) => (name = v), { placeholder: "Name", "aria-label": "Name of the new person" });
		const create = async () => {
			if (name.trim() === "") return input.focus();
			const r = await run(this.project.client, "person.create", { name });
			if (r.status === "committed" && r.created[0]) {
				delete this.panel.dataset["form"];
				location.hash = `#/f/${r.created[0]}`;
			}
		};
		input.addEventListener("keydown", (e) => e.key === "Enter" && void create());
		return h(
			"div",
			null,
			h("h2", null, "Create person"),
			field("Name", input),
			h("p", { class: "hint" }, "The new person has an unknown birth and a death set by the project's default. Both are events on the timeline."),
			button("Create", () => void create()),
		);
	}

	async show(route: string[]): Promise<void> {
		const client = this.project.client;
		this.people = (await client.query("article.list", { types: ["person"] })).filter((p) => p.type === "person");
		const wanted = route[0] ?? null;
		if (wanted !== this.rootFromRoute) {
			this.rootFromRoute = wanted;
			this.expanded.clear();
		}
		this.root = wanted ?? this.root ?? this.people[0]?.id ?? null;
		clear(this.rootSelect, this.people.map((p) => h("option", { value: p.id, selected: p.id === this.root }, p.title)));
		if (!this.infoLive) {
			this.infoLive = new LiveQuery(client, "timeline.info", (i) => {
				this.info = i;
				this.request();
			});
			this.infoLive.request({});
			this.treeLive = new LiveQuery(client, "familyTree.at", (t) => {
				this.tree = t;
				this.draw();
			});
		}
		this.request();
		this.open(this.openEditor);
	}

	async leave(): Promise<void> {
		this.infoLive?.close();
		this.treeLive?.close();
		this.infoLive = this.treeLive = null;
	}

	async flush(): Promise<boolean> {
		return true;
	}

	private request(): void {
		const day = this.info ? (this.info.cursors.inspection ?? this.info.cursors.current) : null;
		if (day === null || this.root === null || !this.treeLive) {
			this.note.hidden = this.root !== null;
			this.note.textContent = this.root === null ? "This project has no people yet." : "";
			return;
		}
		this.note.hidden = true;
		this.treeLive.request({ day, root: this.root, expanded: [...this.expanded], showEnded: this.showEnded });
	}

	// -----------------------------------------------------------------------

	private draw(): void {
		const t = this.tree;
		if (!t) return;
		const { at, width, height } = placePeople(t.people);
		const top = (id: Uuid) => ({ x: at.get(id)!.x + NODE_W / 2, y: at.get(id)!.y });
		const bottom = (id: Uuid) => ({ x: at.get(id)!.x + NODE_W / 2, y: at.get(id)!.y + NODE_H });
		const edgeClass = (holds: FamilyHolds) => `ft-edge ft-${holds}`;
		const edgeTitle = (holds: FamilyHolds, ended?: { by: string }) => (holds === "maybe" ? "Uncertain: a date bounding it is uncertain" : holds === "ended" ? (ended?.by === "death" ? "Ended by death" : "Ended") : "");
		const els: SVGElement[] = [];

		// A union is a bracket under its spouses; its anchor is where its children hang from.
		const anchors = new Map<Uuid, { x: number; y: number }>();
		for (const u of t.unions) {
			const ps = u.spouses.filter((s) => at.has(s));
			if (ps.length < 2) continue;
			const xs = ps.map((s) => bottom(s).x);
			const y = bottom(ps[0]!).y + 12;
			const d = ps.map((s) => `M${bottom(s).x},${bottom(s).y} V${y}`).join(" ") + ` M${Math.min(...xs)},${y} H${Math.max(...xs)}`;
			anchors.set(u.id, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y });
			els.push(svg("path", { d, class: edgeClass(u.holds) }, svg("title", null, edgeTitle(u.holds, u.ended) || "Married")));
		}
		for (const l of t.parentLinks) {
			if (!at.has(l.parent) || !at.has(l.child)) continue;
			const from = (l.union ? anchors.get(l.union) : undefined) ?? bottom(l.parent);
			const to = top(l.child);
			const mid = (from.y + to.y) / 2;
			const d = `M${from.x},${from.y} V${mid} H${to.x} V${to.y}`;
			els.push(svg("path", { d, class: `${edgeClass(l.holds)} ft-${l.nature}` }, svg("title", null, [l.nature === "biological" ? "" : l.nature, edgeTitle(l.holds, l.ended)].filter(Boolean).join(", ") || "Parent")));
		}

		for (const p of t.people) {
			const { x, y } = at.get(p.id)!;
			const label = LIFE_LABEL[p.life];
			els.push(
				svg(
					"g",
					{ class: `ft-person ft-life-${p.life}${p.id === t.root ? " ft-root" : ""}`, transform: `translate(${x},${y})`, tabindex: 0, role: "link", "aria-label": p.name, onclick: () => (location.hash = `#/f/${p.id}`), onkeydown: (e: KeyboardEvent) => e.key === "Enter" && (location.hash = `#/f/${p.id}`) },
					svg("rect", { width: NODE_W, height: NODE_H, rx: 6 }),
					svg("text", { x: NODE_W / 2, y: label ? 19 : 27, "text-anchor": "middle" }, clip(p.name, 18)),
					label ? svg("text", { x: NODE_W / 2, y: 34, "text-anchor": "middle", class: "ft-sub" }, label) : null,
				),
			);
			for (const [dir, n] of [["up", p.hidden.up], ["down", p.hidden.down]] as const) {
				if (n === 0) continue;
				els.push(
					svg(
						"g",
						{ class: "ft-chip", transform: `translate(${x + NODE_W / 2 - 16},${dir === "up" ? y - 22 : y + NODE_H + 4})`, role: "button", tabindex: 0, onclick: () => this.expand(p.id), onkeydown: (e: KeyboardEvent) => e.key === "Enter" && this.expand(p.id) },
						svg("title", null, `Show ${n} more ${dir === "up" ? "above" : "below"}`),
						svg("rect", { width: 32, height: 18, rx: 9 }),
						svg("text", { x: 16, y: 13, "text-anchor": "middle" }, `+${n}`),
					),
				);
			}
		}
		clear(this.canvas, svg("svg", { class: "ft-svg", width, height: height + 24, viewBox: `0 0 ${width} ${height + 24}`, role: "img", "aria-label": "Family tree" }, els));
		this.drawPanel();
	}

	private expand(id: Uuid): void {
		this.expanded.add(id);
		this.request();
	}

	private drawPanel(): void {
		if (this.openEditor === "create") {
			// Kept while the tree redraws, so typing isn't lost.
			if (this.panel.dataset["form"] !== "create") clear(this.panel, this.createForm());
			this.panel.dataset["form"] = "create";
			return;
		}
		delete this.panel.dataset["form"];
		const p = this.tree?.people.find((x) => x.id === this.tree?.root);
		clear(
			this.panel,
			p
				? [
						h("h2", null, p.name),
						h("p", null, LIFE_LABEL[p.life] || "Alive"),
						h("p", null, h("a", { href: `#/p/${p.id}` }, "Open in wiki")),
					]
				: h("p", { class: "hint" }, "No one is selected."),
		);
	}
}

function clip(s: string, n: number): string {
	return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
