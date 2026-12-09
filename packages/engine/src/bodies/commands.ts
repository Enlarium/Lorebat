// Body commands: docs/design/astronomy.md#editing. Names follow
// docs/design/engine-boundary.md#intent-not-patches.
import type { BodyDraft, Commands, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { validateEntity } from "../io/schema.js";
import { CURRENT_VERSION } from "../io/version.js";
import { calendarIds, timelineOf } from "../model/calendars.js";
import { isAncestor, subtree } from "../model/bodies.js";
import { nameOf } from "../model/names.js";
import { ArgsError, confirm, done, reject, uuidArg, type CommandContext, type Handler, type Outcome } from "../commands.js";
import { modeArg, settleSky, skyBefore } from "../timeline/sky-change.js";

type BodyCommand = Extract<keyof Commands, `body.${string}`> | "timeline.setHome";

function bodyArg(ctx: CommandContext, id: unknown, name = "body"): Entity {
	const uuid = uuidArg(id, name);
	const b = ctx.store.get(uuid);
	if (b?.type !== "body") throw new ArgsError(`${uuid} is not a body`);
	return b;
}

/** A body from a draft, in a fresh object: unknown keys are left for the schema to refuse. */
function bodyEntity(uuid: Uuid, draft: BodyDraft, article: unknown): Entity {
	if (typeof draft !== "object" || draft === null || Array.isArray(draft)) throw new ArgsError("draft must be a body");
	const fields = { ...(draft as unknown as Record<string, unknown>) };
	for (const k of ["uuid", "type", "version", "article"]) delete fields[k];
	if (typeof fields["name"] === "string") fields["name"] = fields["name"].trim();
	const e: Entity = { uuid, type: "body", version: { ...CURRENT_VERSION }, ...fields };
	if (typeof article === "string") e["article"] = article;
	return e;
}

/** Why a body can't be stored as it is, or null. */
function problem(ctx: CommandContext, e: Entity): Outcome | null {
	if (typeof e["name"] !== "string" || e["name"] === "") return reject("invalidBody", "A body needs a name.", [e.uuid]);
	const valid = validateEntity(e);
	if (!valid.ok) return reject("invalidBody", `This body isn't valid: it ${valid.message.replace(/^fails its schema: the file /, "")}.`, [e.uuid]);
	const parent = e["parent"] as Uuid | null;
	if (parent !== null) {
		const p = ctx.store.get(parent);
		if (p?.type !== "body") return reject("invalidBody", "A body must orbit another body or a system.", [e.uuid]);
		if (isAncestor(ctx.store, e.uuid, parent)) return reject("loop", `${String(e["name"])} can't orbit ${String(p["name"])}, which orbits it.`, [e.uuid, parent]);
	}
	const ecc = (e["orbit"] as { eccentricity?: { m: number; e: number } } | undefined)?.eccentricity;
	if (ecc && !(Number(`${ecc.m}e${ecc.e}`) >= 0 && Number(`${ecc.m}e${ecc.e}`) < 1)) {
		return reject("invalidBody", "An eccentricity must be at least 0 and below 1.", [e.uuid]);
	}
	return null;
}

const bodyCreate: Handler<"body.create"> = (ctx, args) => {
	const mode = modeArg(args.mode);
	const e = bodyEntity(ctx.newUuid(), args.draft, undefined);
	const p = problem(ctx, e);
	if (p) return p;
	const before = skyBefore(ctx);
	ctx.tx.put(e);
	const settled = settleSky(ctx, before, mode);
	return settled.kind === "done" ? { kind: "done", created: [e.uuid] } : settled;
};

const bodyEdit: Handler<"body.edit"> = (ctx, args) => {
	const mode = modeArg(args.mode);
	const old = bodyArg(ctx, args.body);
	const e = bodyEntity(old.uuid, args.draft, old["article"]);
	if (e["kind"] !== old["kind"] && (e["kind"] === "system") !== (old["kind"] === "system")) {
		return reject("unsupported", "A body can't become a system, or a system a body.", [old.uuid]);
	}
	const p = problem(ctx, e);
	if (p) return p;
	if (JSON.stringify({ ...e, version: null }) === JSON.stringify({ ...old, version: null })) return done;
	const before = skyBefore(ctx);
	ctx.tx.put(e);
	return settleSky(ctx, before, mode);
};

const bodySetParent: Handler<"body.setParent"> = (ctx, args) => {
	const mode = modeArg(args.mode);
	const b = bodyArg(ctx, args.body);
	const parent = bodyArg(ctx, args.parent, "parent");
	if (b["kind"] === "system") return reject("unsupported", "A system has no parent.", [b.uuid]);
	if (b["parent"] === parent.uuid) return done;
	if (isAncestor(ctx.store, b.uuid, parent.uuid)) return reject("loop", `${String(b["name"])} can't orbit ${String(parent["name"])}, which orbits it.`, [b.uuid, parent.uuid]);
	const before = skyBefore(ctx);
	ctx.tx.update(b.uuid, (c) => (c["parent"] = parent.uuid));
	return settleSky(ctx, before, mode);
};

const bodyDelete: Handler<"body.delete"> = (ctx, args) => {
	const mode = modeArg(args.mode);
	const b = bodyArg(ctx, args.body);
	const gone = subtree(ctx.store, b.uuid);
	const goneSet = new Set(gone);
	// A calendar's bodies can't go: it would have no year or month.
	const users = calendarIds(ctx.store)
		.map((id) => ctx.store.get(id)!)
		.filter((c) => [c["body"], c["satellite"]].some((u) => typeof u === "string" && goneSet.has(u)));
	if (users.length > 0) {
		return reject("inUse", `${users.map((c) => String(c["name"])).join(", ")} follow${users.length === 1 ? "s" : ""} ${String(b["name"])}${gone.length > 1 ? " or a body orbiting it" : ""}. Change ${users.length === 1 ? "it" : "them"} to another body first.`, [b.uuid, ...users.map((c) => c.uuid)]);
	}
	if (gone.length > 1 && !ctx.confirmed("deleteSubtree")) {
		const names = gone.slice(1, 6).map((u) => nameOf(ctx.store, u));
		const more = gone.length > 6 ? ` and ${gone.length - 6} more` : "";
		return confirm("deleteSubtree", gone, `${String(b["name"])} is orbited by ${names.join(", ")}${more}. They will be deleted too.`);
	}
	const before = skyBefore(ctx);
	// The home world is cleared, as references must not break.
	const t = timelineOf(ctx.store);
	if (t && typeof t["home"] === "string" && goneSet.has(t["home"])) ctx.tx.update(t.uuid, (c) => delete c["home"]);
	for (const id of gone) {
		const e = ctx.store.get(id)!;
		// Its article becomes a generic article under the body's name, as for events.
		const articleId = e["article"] as Uuid | undefined;
		const article = articleId === undefined ? undefined : ctx.store.get(articleId);
		if (article?.type === "article" && article["subject"] === id) {
			ctx.tx.update(article.uuid, (a) => {
				delete a["subject"];
				a["title"] = e["name"];
				const aliases = e["aliases"] as string[] | undefined;
				if (aliases && aliases.length > 0) a["aliases"] = [...aliases];
			});
		}
		ctx.tx.remove(id);
	}
	return settleSky(ctx, before, mode);
};

/** The home world sets the length of the timeline's day, so changing it moves the calendars that follow bodies. */
const timelineSetHome: Handler<"timeline.setHome"> = (ctx, args) => {
	const mode = modeArg(args.mode);
	const t = timelineOf(ctx.store);
	if (!t) throw new ArgsError("the project has no timeline");
	const home = args.body === null ? null : bodyArg(ctx, args.body);
	if (home && home["kind"] === "system") return reject("unsupported", "The home world must be a body, not a system.", [home.uuid]);
	if (((t["home"] as Uuid | undefined) ?? null) === (home?.uuid ?? null)) return done;
	const before = skyBefore(ctx);
	ctx.tx.update(t.uuid, (c) => {
		if (home) c["home"] = home.uuid;
		else delete c["home"];
	});
	return settleSky(ctx, before, mode);
};

export const bodyCommands: { [N in BodyCommand]: Handler<N> } = {
	"body.create": bodyCreate,
	"body.edit": bodyEdit,
	"body.setParent": bodySetParent,
	"body.delete": bodyDelete,
	"timeline.setHome": timelineSetHome,
};
