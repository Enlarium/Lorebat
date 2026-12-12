// People commands: docs/requirements/entities.md and docs/requirements/events.md#births-and-deaths.
import type { Commands, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { CURRENT_VERSION } from "../io/version.js";
import { ArgsError, stringArg, type Handler } from "../commands.js";

type PersonCommand = Extract<keyof Commands, `person.${string}`>;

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

export const peopleCommands: { [N in PersonCommand]: Handler<N> } = { "person.create": create };
