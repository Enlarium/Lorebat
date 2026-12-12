// People commands: docs/requirements/entities.md and docs/requirements/events.md#births-and-deaths.
import type { Commands, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { CURRENT_VERSION } from "../io/version.js";
import { nameOf } from "../model/names.js";
import { ArgsError, stringArg, uuidArg, type CommandContext, type Handler } from "../commands.js";

type PeopleCommand = Extract<keyof Commands, `person.${string}` | `relationship.${string}`>;

/** A person with a birth and a death event, created together: birth unknown, death by the project's default. */
const create: Handler<"person.create"> = (ctx, args) => {
	const name = stringArg(args.name, "name").trim();
	if (name === "") throw new ArgsError("a person needs a name");
	const [person, birth, death] = [ctx.newUuid(), ctx.newUuid(), ctx.newUuid()] as [Uuid, Uuid, Uuid];
	const project = ctx.store.get(ctx.store.roots.project);
	const settings = project && ctx.store.get(project["settings"] as Uuid);
	const deathPoint = settings?.["defaultDeathState"] === "unknown" ? { state: "unknown" } : { state: "indeterminate", dir: "future" };
	const event = (uuid: Uuid, kind: "birth" | "death", title: string, point: object): Entity => ({
		uuid,
		type: "event",
		version: { ...CURRENT_VERSION },
		name: `${title} of ${name}`,
		kind,
		start: point,
		end: point,
		description: "",
		tags: [],
		participants: [],
		places: [],
		subject: person,
	});
	ctx.tx.put(event(birth, "birth", "Birth", { state: "unknown" }));
	ctx.tx.put(event(death, "death", "Death", deathPoint));
	ctx.tx.put({ uuid: person, type: "person", version: { ...CURRENT_VERSION }, name, birth, death, notes: "" });
	return { kind: "done", created: [person] };
};

const STARTS = {
	dating: { name: "Began dating", category: "dating", role: "partner" },
	betrothed: { name: "Betrothal", category: "betrothal", role: "partner" },
	married: { name: "Wedding", category: "wedding", role: "spouse" },
	parent: { name: "Adoption", category: "adoption", role: "" },
} as const;

function personArg(ctx: CommandContext, id: unknown, name: string): Entity {
	const e = ctx.store.get(uuidArg(id, name));
	if (e?.type !== "person") throw new ArgsError(`${name} must be a person`);
	return e;
}

const relationshipCreate: Handler<"relationship.create"> = (ctx, args) => {
	const kind = args.kind as string;
	if (!(kind in STARTS)) throw new ArgsError("kind must be dating, betrothed, married or parent");
	const uuid = ctx.newUuid();
	let participants: { entity: Uuid; role: string }[];
	let nature: string | undefined;
	let start: { event: Uuid; point: "end" } | null = null;
	if (args.kind === "parent") {
		const parent = personArg(ctx, args.parent, "parent");
		const child = personArg(ctx, args.child, "child");
		if (parent.uuid === child.uuid) throw new ArgsError("a person can't be their own parent");
		nature = args.nature ?? "biological";
		if (!["biological", "adoptive", "other"].includes(nature)) throw new ArgsError("nature must be biological, adoptive or other");
		participants = [{ entity: parent.uuid, role: "parent" }, { entity: child.uuid, role: "child" }];
		// A biological parent starts at the child's birth, shared with the other parents.
		if (nature === "biological" && typeof child["birth"] === "string") start = { event: child["birth"], point: "end" };
	} else {
		if (!Array.isArray(args.people)) throw new ArgsError("people must be a list");
		const ids = [...new Set(args.people.map((p, i) => personArg(ctx, p, `people[${i}]`).uuid))];
		if (ids.length < 2) throw new ArgsError("a relationship needs at least two different people");
		participants = ids.map((entity) => ({ entity, role: STARTS[args.kind].role }));
	}
	if (!start) {
		const s = STARTS[args.kind];
		const event = ctx.newUuid();
		const names = participants.map((p) => nameOf(ctx.store, p.entity)).join(" & ");
		ctx.tx.put({
			uuid: event,
			type: "event",
			version: { ...CURRENT_VERSION },
			name: `${s.name}: ${names}`,
			kind: "general",
			start: { state: "unknown" },
			end: { state: "unknown" },
			category: s.category,
			description: "",
			tags: [],
			participants: [],
			places: [],
		});
		start = { event, point: "end" };
	}
	ctx.tx.put({ uuid, type: "relationship", version: { ...CURRENT_VERSION }, kind, ...(nature ? { nature } : {}), participants, start, end: null, notes: "" });
	return { kind: "done", created: [uuid] };
};

export const peopleCommands: { [N in PeopleCommand]: Handler<N> } = { "person.create": create, "relationship.create": relationshipCreate };
