// familyTree.at: docs/requirements/family-tree.md.
//
// Who is in the tree and how they are placed depends only on the graph, so it holds still as the
// day moves; the day only decides how each person and edge is drawn. The engine gives each person
// a generation and the order they are listed in. The UI maps generations to rows and order to
// columns.
import type { FamilyTree, FamilyTreeArgs, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { nameOf } from "../model/names.js";
import { sortDay, type TimePoint } from "../model/points.js";
import { birthSpan, deathSpan, evaluate } from "../model/relationships.js";
import type { Store } from "../model/store.js";
import { ArgsError } from "../wiki/commands.js";

const DEFAULT_UP = 3;
const DEFAULT_DOWN = 2;

type Line = "root" | "up" | "down" | "side";
type Nature = "biological" | "adoptive" | "other";

interface ParentRel {
	id: Uuid;
	parent: Uuid;
	child: Uuid;
	nature: Nature;
	entity: Entity;
}

interface Marriage {
	id: Uuid;
	spouses: Uuid[];
	entity: Entity;
}

interface Placed {
	gen: number;
	line: Line;
	/** The person this one was reached through, for spouses. */
	via: Uuid | null;
}

export function familyTreeAt(store: Store, args: Record<string, unknown>): FamilyTree {
	const a = args as unknown as FamilyTreeArgs;
	if (typeof a.day !== "number" || Number.isNaN(a.day)) throw new ArgsError("familyTree.at needs a day");
	if (store.get(a.root)?.type !== "person") throw new ArgsError(`no person ${String(a.root)}`);
	const up = Math.max(0, a.up ?? DEFAULT_UP);
	const down = Math.max(0, a.down ?? DEFAULT_DOWN);
	const expanded = new Set(a.expanded ?? []);
	const isPerson = (id: Uuid) => store.get(id)?.type === "person";

	// The family structure, from `parent` and `married` relationships between people.
	const parentRels: ParentRel[] = [];
	const marriages: Marriage[] = [];
	for (const r of store.ofType("relationship")) {
		const ps = (r["participants"] as { entity: Uuid; role?: string }[] | undefined) ?? [];
		if (r["kind"] === "parent") {
			const parent = ps.find((p) => p.role === "parent")?.entity;
			const child = ps.find((p) => p.role === "child")?.entity;
			if (parent && child && parent !== child && isPerson(parent) && isPerson(child)) parentRels.push({ id: r.uuid, parent, child, nature: r["nature"] as Nature, entity: r });
		} else if (r["kind"] === "married") {
			const spouses = [...new Set(ps.map((p) => p.entity).filter(isPerson))];
			if (spouses.length >= 2) marriages.push({ id: r.uuid, spouses, entity: r });
		}
	}
	parentRels.sort((x, y) => (x.id < y.id ? -1 : 1));
	marriages.sort((x, y) => (x.id < y.id ? -1 : 1));
	const parentsOf = group(parentRels, (r) => r.child);
	const childrenOf = group(parentRels, (r) => r.parent);
	const marriagesOf = new Map<Uuid, Marriage[]>();
	for (const m of marriages) for (const s of m.spouses) (marriagesOf.get(s) ?? marriagesOf.set(s, []).get(s)!).push(m);

	// Breadth first from the root, so a person reached twice is placed at the first depth found.
	const placed = new Map<Uuid, Placed>();
	const queue: Uuid[] = [];
	const place = (id: Uuid, gen: number, line: Line, via: Uuid | null) => {
		if (placed.has(id)) return;
		placed.set(id, { gen, line, via });
		queue.push(id);
	};
	place(a.root, 0, "root", null);
	for (let i = 0; i < queue.length; i++) {
		const id = queue[i]!;
		const me = placed.get(id)!;
		const open = expanded.has(id);
		for (const m of marriagesOf.get(id) ?? []) for (const s of m.spouses) place(s, me.gen, "side", id);
		if (me.line === "root" || me.line === "up" || open) {
			for (const r of parentsOf.get(id) ?? []) {
				if (me.gen - 1 >= -up || open) place(r.parent, me.gen - 1, me.line === "side" ? "side" : "up", null);
			}
		}
		if (me.line === "root") {
			// Siblings: the other children of the root's parents, at no extra depth.
			for (const r of parentsOf.get(id) ?? []) {
				if (!placed.has(r.parent)) continue;
				for (const c of childrenOf.get(r.parent) ?? []) place(c.child, 0, "side", null);
			}
		}
		if (me.line === "root" || me.line === "down" || open) {
			for (const r of childrenOf.get(id) ?? []) {
				if (me.gen + 1 <= down || open) place(r.child, me.gen + 1, me.line === "side" ? "side" : "down", null);
			}
		}
	}

	// People at the day.
	const people: FamilyTree["people"] = [];
	for (const [id, p] of placed) {
		const person = store.get(id)!;
		const born = birthSpan(store, person);
		const died = deathSpan(store, person);
		let life: FamilyTree["people"][number]["life"] = "alive";
		if (born && born.lo > a.day) life = "unborn";
		else if (died && died.hi <= a.day) life = "dead";
		else if ((born && born.hi > a.day) || (died && died.lo <= a.day)) life = "maybe";
		const hiddenUp = new Set((parentsOf.get(id) ?? []).filter((r) => !placed.has(r.parent)).map((r) => r.parent));
		const hiddenDown = new Set((childrenOf.get(id) ?? []).filter((r) => !placed.has(r.child)).map((r) => r.child));
		people.push({ id, name: nameOf(store, id), life, generation: p.gen, hidden: { up: hiddenUp.size, down: hiddenDown.size } });
	}
	// Order: by generation, then siblings by birth (unknown last), each spouse next to the person who reached them.
	const birth = (id: Uuid) => sortDay(store.get<Entity>(store.get(id)!["birth"] as Uuid)?.["start"] as TimePoint | undefined);
	const spousesOf = new Map<Uuid, Uuid[]>();
	for (const [id, p] of placed) if (p.via) (spousesOf.get(p.via) ?? spousesOf.set(p.via, []).get(p.via)!).push(id);
	const rank = (id: Uuid): [number, number, string] => {
		const via = placed.get(id)!.via;
		return via ? [birth(via), 1, id] : [birth(id), 0, id];
	};
	const key = new Map(people.map((p) => [p.id, rank(p.id)]));
	const anchor = (id: Uuid): Uuid => placed.get(id)!.via ?? id;
	people.sort((x, y) => {
		if (x.generation !== y.generation) return x.generation - y.generation;
		const ax = key.get(anchor(x.id))!;
		const ay = key.get(anchor(y.id))!;
		if (ax[0] !== ay[0]) return ax[0] < ay[0] ? -1 : 1;
		if (anchor(x.id) !== anchor(y.id)) return anchor(x.id) < anchor(y.id) ? -1 : 1;
		const kx = key.get(x.id)!;
		const ky = key.get(y.id)!;
		return kx[1] !== ky[1] ? kx[1] - ky[1] : kx[2] < ky[2] ? -1 : kx[2] > ky[2] ? 1 : 0;
	});

	// Unions and parent links, with how they hold at the day.
	const unions: FamilyTree["unions"] = [];
	const unionOf = new Map<Uuid, Marriage>();
	const show = (holds: ReturnType<typeof evaluate>): FamilyTree["unions"][number]["holds"] | null => {
		if (holds.holds === "yes" || holds.holds === "maybe") return holds.holds;
		return holds.ended && a.showEnded ? "ended" : null;
	};
	for (const m of marriages) {
		const spouses = m.spouses.filter((s) => placed.has(s));
		if (spouses.length < 2) continue;
		const ev = evaluate(store, m.entity, a.day);
		const holds = show(ev);
		if (!holds) continue;
		unions.push({ id: m.id, relationship: m.id, spouses, holds, ...(holds === "ended" && ev.ended ? { ended: endInfo(ev.ended) } : {}) });
		unionOf.set(m.id, m);
	}
	const parentLinks: FamilyTree["parentLinks"] = [];
	for (const r of parentRels) {
		if (!placed.has(r.parent) || !placed.has(r.child)) continue;
		const ev = evaluate(store, r.entity, a.day);
		const holds = show(ev);
		if (!holds) continue;
		// The child hangs from a union when another of its parent links comes from a spouse of the same union.
		const siblings = (parentsOf.get(r.child) ?? []).filter((o) => o.id !== r.id);
		const union = unions.find((u) => u.spouses.includes(r.parent) && siblings.some((o) => u.spouses.includes(o.parent)));
		parentLinks.push({ id: r.id, relationship: r.id, parent: r.parent, child: r.child, nature: r.nature, holds, ...(union ? { union: union.id } : {}), ...(holds === "ended" && ev.ended ? { ended: endInfo(ev.ended) } : {}) });
	}
	return { root: a.root, people, unions, parentLinks };
}

function endInfo(e: { by: "event" | "death"; event?: Uuid }): { by: "event" | "death"; event?: Uuid } {
	return e.event && e.by === "event" ? { by: e.by, event: e.event } : { by: e.by };
}

function group<T>(items: T[], by: (t: T) => Uuid): Map<Uuid, T[]> {
	const out = new Map<Uuid, T[]>();
	for (const t of items) (out.get(by(t)) ?? out.set(by(t), []).get(by(t))!).push(t);
	return out;
}
