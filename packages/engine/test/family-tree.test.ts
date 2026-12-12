import type { FamilyTreeArgs } from "@lorebat/protocol";
import { beforeEach, describe, expect, it } from "vitest";
import { withFile, readFixture, uuid } from "./helpers.js";
import { Harness } from "./harness.js";

const ADA = uuid(30);
const BRAN = uuid(31);
const CLEO = uuid(200);
const DION = uuid(201);
const MARRIAGE = uuid(50);

const version = { major: 0, minor: 0, patch: 9 };
const json = (v: unknown) => JSON.stringify(v, null, "\t") + "\n";
const event = (n: number, name: string, subject: string, start: object, end = start) =>
	[`events/${uuid(n)}.json`, json({ uuid: uuid(n), type: "event", version, name, kind: "general", start, end, description: "", tags: [], participants: [], places: [], subject })] as const;
const person = (id: string, name: string, birth: number, death: number) => [`people/${id}.json`, json({ uuid: id, type: "person", version, name, birth: uuid(birth), death: uuid(death), notes: "" })] as const;
const exact = (t: number) => ({ state: "exact", t });
const parent = (n: number, who: string, child: string, bornEvent: number) =>
	[`relationships/${uuid(n)}.json`, json({ uuid: uuid(n), type: "relationship", version, kind: "parent", nature: "biological", participants: [{ entity: who, role: "parent" }, { entity: child, role: "child" }], start: { event: uuid(bornEvent), point: "start" }, end: null, notes: "" })] as const;

/** Ada and Bran, married at WEDDING_END, with a child Cleo born at 900000000 and a grandchild Dion. */
function files() {
	let f = readFixture("minimal");
	const add = ([path, content]: readonly [string, string]) => (f = withFile(f, path, content));
	add(event(210, "Birth of Cleo", CLEO, exact(900_000_000)));
	add(event(211, "Death of Cleo", CLEO, { state: "unknown" }));
	add(person(CLEO, "Cleo", 210, 211));
	add(parent(220, ADA, CLEO, 210));
	add(parent(221, BRAN, CLEO, 210));
	add(event(212, "Birth of Dion", DION, exact(1_200_000_000)));
	add(event(213, "Death of Dion", DION, { state: "unknown" }));
	add(person(DION, "Dion", 212, 213));
	add(parent(222, CLEO, DION, 212));
	return f;
}

let h: Harness;
beforeEach(() => {
	h = new Harness();
	h.open(files());
});

const tree = (args: Omit<FamilyTreeArgs, "root">) => h.q("familyTree.at", { root: CLEO, ...args });

describe("familyTree.at", () => {
	it("places parents above, spouses beside, children below", () => {
		const t = tree({ day: 1_300_000_000 });
		const gen = Object.fromEntries(t.people.map((p) => [p.id, p.generation]));
		expect(gen).toEqual({ [ADA]: -1, [BRAN]: -1, [CLEO]: 0, [DION]: 1 });
		expect(t.unions.map((u) => [u.id, u.holds])).toEqual([[MARRIAGE, "yes"]]);
		expect(t.parentLinks.find((l) => l.parent === ADA)).toMatchObject({ child: CLEO, nature: "biological", holds: "yes", union: MARRIAGE });
		expect(t.parentLinks.find((l) => l.parent === CLEO)?.union).toBeUndefined();
		expect(t.people.map((p) => p.generation)).toEqual([...t.people.map((p) => p.generation)].sort((a, b) => a - b));
	});

	it("keeps the same people as the day moves, changing only how they hold", () => {
		const before = tree({ day: 0 });
		const after = tree({ day: 1_300_000_000 });
		expect(before.people.map((p) => p.id)).toEqual(after.people.map((p) => p.id));
		expect(before.people.find((p) => p.id === CLEO)?.life).toBe("unborn");
		expect(after.people.find((p) => p.id === CLEO)?.life).toBe("alive");
		// Before the wedding the union is not drawn, nor are parent links before the birth.
		expect(before.unions).toEqual([]);
		expect(before.parentLinks).toEqual([]);
	});

	it("starts a marriage when its wedding ends", () => {
		const end = 777_772_800;
		expect(tree({ day: end - 1 }).unions).toEqual([]);
		expect(tree({ day: end }).unions[0]?.holds).toBe("yes");
	});

	it("draws a marriage as maybe while its wedding date is uncertain", () => {
		const uncertain = { state: "bounded", start: exact(777_000_000), end: exact(778_000_000) };
		const [path, content] = event(42, "Wedding", ADA, uncertain);
		const hh = new Harness();
		hh.open(withFile(files(), path, content));
		const at = (day: number) => hh.q("familyTree.at", { root: CLEO, day }).unions[0]?.holds;
		expect(at(776_000_000)).toBeUndefined();
		expect(at(777_500_000)).toBe("maybe");
		expect(at(779_000_000)).toBe("yes");
	});

	it("ends a marriage by death, shown only on request", () => {
		const dies = event(300, "Ada dies", ADA, exact(1_000_000_000));
		let g = withFile(files(), dies[0], dies[1]);
		g = withFile(g, `people/${ADA}.json`, json({ uuid: ADA, type: "person", version, name: "Ada", birth: uuid(40), death: uuid(300), notes: "" }));
		const hh = new Harness();
		hh.open(g);
		const args = { root: CLEO, day: 1_100_000_000 };
		const hidden = hh.q("familyTree.at", args);
		expect(hidden.unions).toEqual([]);
		expect(hidden.people.find((p) => p.id === ADA)?.life).toBe("dead");
		const shown = hh.q("familyTree.at", { ...args, showEnded: true });
		expect(shown.unions[0]).toMatchObject({ holds: "ended", ended: { by: "death" } });
	});

	it("limits depth and counts what is hidden, then expands on request", () => {
		const t = tree({ day: 1_300_000_000, up: 0, down: 0 });
		expect(t.people.map((p) => p.id).sort()).toEqual([CLEO].sort());
		expect(t.people[0]?.hidden).toEqual({ up: 2, down: 1 });
		const open = tree({ day: 1_300_000_000, up: 0, down: 0, expanded: [CLEO] });
		expect(open.people.map((p) => p.id).sort()).toEqual([ADA, BRAN, CLEO, DION].sort());
	});

	it("rejects a root that is not a person", () => {
		expect(h.send({ kind: "query", name: "familyTree.at", args: { day: 0, root: uuid(80) } }).ok).toBe(false);
	});

	it("creates a person with a birth and a death, who can root a tree", () => {
		const r = h.cmd("person.create", { name: "  Edda " });
		expect(r.status).toBe("committed");
		const id = (r as { created: string[] }).created[0]!;
		const [person] = h.q("entity.get", { ids: [id] });
		expect(person).toMatchObject({ type: "person", name: "Edda" });
		const events = h.q("entity.get", { ids: [person!["birth"] as string, person!["death"] as string] });
		expect(events.map((e) => [e!["kind"], (e!["start"] as { state: string }).state])).toEqual([["birth", "unknown"], ["death", "indeterminate"]]);
		expect(tree({ day: 0 }).people.length).toBeGreaterThan(0);
		expect(h.q("familyTree.at", { root: id, day: 0 }).people.map((p) => p.name)).toEqual(["Edda"]);
		expect(h.cmd("history.undo", {}).status).toBe("committed");
		expect(h.q("entity.get", { ids: [id] })).toEqual([null]);
	});

	it("refuses a blank name", () => {
		expect(h.send({ kind: "command", name: "person.create", args: { name: "  " } }).ok).toBe(false);
	});

	it("creates relationships that shape the tree", () => {
		const made = (name: string) => (h.cmd("person.create", { name }) as { created: string[] }).created[0]!;
		const eve = made("Eve");
		const flynn = made("Flynn");
		expect(h.cmd("relationship.create", { kind: "married", people: [eve, flynn] }).status).toBe("committed");
		const kid = made("Kit");
		expect(h.cmd("relationship.create", { kind: "parent", parent: eve, child: kid }).status).toBe("committed");
		expect(h.cmd("relationship.create", { kind: "parent", parent: flynn, child: kid, nature: "adoptive" }).status).toBe("committed");
		// Their times are unknown, so nothing holds yet, but the structure is there.
		const t = h.q("familyTree.at", { root: kid, day: 0, showEnded: true });
		expect(t.people.map((p) => [p.name, p.generation]).sort()).toEqual([["Eve", -1], ["Flynn", -1], ["Kit", 0]]);
	});

	it("rejects a relationship with oneself or a non-person", () => {
		const bad = (args: unknown) => h.send({ kind: "command", name: "relationship.create", args }).ok;
		expect(bad({ kind: "married", people: [ADA, ADA] })).toBe(false);
		expect(bad({ kind: "parent", parent: ADA, child: ADA })).toBe(false);
		expect(bad({ kind: "married", people: [ADA, uuid(80)] })).toBe(false);
		expect(bad({ kind: "general", people: [ADA, BRAN] })).toBe(false);
	});
});
