// Timeline commands: the timeline's span, calendars
// (docs/format/calendars/editing.md), events (docs/timeline/events.md)
// and the calendar each view displays. Names follow docs/app/commands.md#intent-not-patches.
import type { CalendarDraft, Commands, TimePoint, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import { validateEntity, validateFragment } from "../io/schema.js";
import { astronomy } from "../model/bodies.js";
import { solarDayOf, yearOf } from "../model/cycles.js";
import { CURRENT_VERSION } from "../io/version.js";
import { compileEntity, timelineOf, type Span } from "../model/calendars.js";
import { applySpanShrink, instantLabelMap, outsideSpan, pointOutside, remapProject } from "../model/calendar-edit.js";
import { MAX_T, MIN_T } from "../kernels/time/index.js";
import { brokenCalendar, shrinkTo } from "./sky-change.js";
import { nameOf } from "../model/names.js";
import { ArgsError, confirm, done, reject, stringArg, uuidArg, type CommandContext, type Handler, type Outcome } from "../commands.js";

type TimelineCommand = Extract<keyof Commands, `timeline.${string}` | `calendar.${string}` | `event.${string}` | `view.${string}`>;


/** The draft's fields, in a fresh object: unknown keys are left for the schema to refuse. */
function calendarEntity(uuid: Uuid, draft: CalendarDraft): Entity {
	if (typeof draft !== "object" || draft === null || Array.isArray(draft)) throw new ArgsError("value must be a calendar");
	const fields = { ...(draft as unknown as Record<string, unknown>) };
	for (const k of ["uuid", "type", "version"]) delete fields[k];
	return { uuid, type: "calendar", version: { ...CURRENT_VERSION }, ...fields };
}

function calendarArg(ctx: CommandContext, id: unknown): Entity {
	const uuid = uuidArg(id, "calendar");
	const cal = ctx.store.get(uuid);
	if (cal?.type !== "calendar") throw new ArgsError(`${uuid} is not a calendar`);
	return cal;
}

function timeline(ctx: CommandContext): Entity {
	const t = timelineOf(ctx.store);
	if (!t) throw new ArgsError("the project has no timeline");
	return t;
}

// ---------------------------------------------------------------------------
// The timeline's span

function intArg(v: unknown, name: string): number {
	if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new ArgsError(`${name} must be an integer`);
	return v;
}

const timelineSetSpan: Handler<"timeline.setSpan"> = (ctx, args) => {
	const min = intArg(args.min, "min");
	const max = intArg(args.max, "max");
	if (min < MIN_T || max > MAX_T) return reject("invalidSpan", "The timeline can't reach that far: instants run to about 285 million years either side of t = 0.");
	if (min > max) return reject("invalidSpan", "The timeline must start on or before the instant it ends.");
	const t = timeline(ctx);
	const old = t["span"] as Span;
	if (old.min === min && old.max === max) return done;
	const span = { min, max };
	const next = ctx.tx.update(t.uuid, (c) => (c["span"] = span));
	const broken = brokenCalendar(ctx, next);
	if (broken) return reject("invalidSpan", `The calendars can't cover this span: ${broken.message}.`, [broken.id]);
	return shrinkTo(ctx, span, "The new span leaves dates in") ?? done;
};

// ---------------------------------------------------------------------------
// Calendars

const DEFAULT_MONTHS = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"];

/**
 * The body a new calendar follows: that of the timeline's first calendar that names one, else the
 * first body orbiting a star; either only if it has a year and a day.
 */
function defaultBody(ctx: CommandContext, t: Entity): Uuid | null {
	const sky = astronomy(ctx.store);
	const candidates = [...(t["calendars"] as Uuid[]).map((id) => ctx.store.get(id)?.["body"] as Uuid | undefined), ...sky.order];
	return candidates.find((id): id is Uuid => id !== undefined && typeof yearOf(sky, id) !== "string" && typeof solarDayOf(sky, id) !== "string") ?? null;
}

const calendarCreate: Handler<"calendar.create"> = (ctx, args) => {
	const name = stringArg(args.name, "name").trim();
	if (name === "") throw new ArgsError("a calendar needs a name");
	const t = timeline(ctx);
	const uuid = ctx.newUuid();
	let entity: Entity;
	if (args.template !== undefined) {
		const template = calendarArg(ctx, args.template);
		const copy = structuredClone(template);
		// Fresh month ids, with leap rules and the leap month following them.
		const ids = new Map<Uuid, Uuid>();
		for (const m of copy["months"] as { id: Uuid }[]) {
			const id = ctx.newUuid();
			ids.set(m.id, id);
			m.id = id;
		}
		for (const r of copy["leapRules"] as { month: Uuid }[]) r.month = ids.get(r.month) ?? r.month;
		if (typeof copy["leapMonth"] === "string") copy["leapMonth"] = ids.get(copy["leapMonth"]) ?? copy["leapMonth"];
		entity = { ...copy, uuid, name };
	} else {
		const body = defaultBody(ctx, t);
		if (body === null) return reject("noBody", "A calendar follows the year and day of a body orbiting a star. Add one in the astronomical view first.");
		// Twelve months of thirty days and a seven-day week, its year 1 beginning at t = 0.
		entity = {
			uuid,
			type: "calendar",
			version: { ...CURRENT_VERSION },
			name,
			kind: "solar",
			intercalation: "rules",
			body,
			epoch: 0,
			epochYear: 1,
			epochWeekday: 0,
			yearNumbering: { kind: "astronomical" },
			range: { minYear: -9999, maxYear: 9999 },
			months: DEFAULT_MONTHS.map((n) => ({ id: ctx.newUuid(), name: n, length: 30 })),
			weekdays: ["First day", "Second day", "Third day", "Fourth day", "Fifth day", "Sixth day", "Seventh day"],
			leapRules: [],
		};
	}
	const compiled = compileEntity(entity, t, astronomy(ctx.store));
	if (!compiled.ok) return reject("invalidCalendar", `The new calendar can't be used with this timeline: it ${compiled.message.replace(/^calendar .*? /, "")}.`);
	ctx.tx.put(entity);
	ctx.tx.update(t.uuid, (c) => (c["calendars"] = [...(c["calendars"] as Uuid[]), uuid]));
	return { kind: "done", created: [uuid] };
};

const calendarEdit: Handler<"calendar.edit"> = (ctx, args) => {
	const old = calendarArg(ctx, args.calendar);
	if (args.mode !== "keepMoments" && args.mode !== "keepLabels") throw new ArgsError("mode must be keepMoments or keepLabels");
	const next = calendarEntity(old.uuid, args.value);
	const t = timeline(ctx);

	const valid = validateEntity(next);
	if (!valid.ok) return reject("invalidCalendar", `This calendar isn't valid: it ${valid.message}.`, [old.uuid]);
	if (old["intercalation"] === "mean" || next["intercalation"] === "mean") {
		return reject("unsupported", "Calendars with mean intercalation can't be edited here yet.", [old.uuid]);
	}
	const newC = compileEntity(next, t, astronomy(ctx.store));
	if (!newC.ok) return reject("invalidCalendar", `This calendar can't be used: ${newC.message}.`, [old.uuid]);
	if (JSON.stringify(next) === JSON.stringify({ ...old, version: next["version"] })) return done;

	ctx.tx.put(next);
	if (args.mode === "keepLabels") {
		const oldC = compileEntity(old, t, astronomy(ctx.store));
		if (!oldC.ok) return reject("invalidCalendar", `The calendar as stored can't be computed, so its labels can't be kept: ${oldC.message}.`, [old.uuid]);
		const ids = (e: Entity) => (e["months"] as { id: Uuid }[]).map((m) => m.id);
		remapProject(ctx.tx, ctx.store, old.uuid, instantLabelMap(oldC, ids(old), newC, ids(next)), t, astronomy(ctx.store));
		// A re-snapped or remapped other calendar must still compute.
		for (const id of t["calendars"] as Uuid[]) {
			const other = ctx.store.get(id);
			if (id === old.uuid || other?.type !== "calendar") continue;
			const r = compileEntity(other, t, astronomy(ctx.store));
			if (!r.ok) return reject("invalidCalendar", `Keeping labels would break another calendar: ${r.message}.`, [old.uuid, id]);
		}
		const span = t["span"] as Span;
		const outside = outsideSpan(ctx.store, span);
		if (outside.length > 0) {
			if (!ctx.confirmed("shrinkRange")) {
				const names = outside.slice(0, 5).map((u) => nameOf(ctx.store, u));
				const more = outside.length > 5 ? ` and ${outside.length - 5} more` : "";
				return confirm("shrinkRange", outside, `Keeping labels moves dates in ${names.join(", ")}${more} outside the timeline. They will become indeterminate past or future.`);
			}
			applySpanShrink(ctx.tx, ctx.store, span);
		}
	}
	return done;
};

const calendarDelete: Handler<"calendar.delete"> = (ctx, args) => {
	const cal = calendarArg(ctx, args.calendar);
	const t = timeline(ctx);
	const list = t["calendars"] as Uuid[];
	if (list.length <= 1) return reject("lastCalendar", "A timeline needs at least one calendar.", [cal.uuid]);
	const users = [...ctx.store.ofType("recurrence"), ...ctx.store.ofType("binding")].filter((e) => e["calendar"] === cal.uuid).map((e) => e.uuid);
	if (users.length > 0) {
		const names = users.map((u) => nameOf(ctx.store, u)).join(", ");
		return reject("inUse", `${String(cal["name"])} is used by ${names}. Change them to another calendar first.`, [cal.uuid, ...users]);
	}
	ctx.tx.update(t.uuid, (c) => (c["calendars"] = list.filter((id) => id !== cal.uuid)));
	// Views that displayed it fall back to the counter.
	const project = ctx.store.get(ctx.store.roots.project);
	const view = project ? ctx.store.get(project["view"] as Uuid) : undefined;
	const display = view?.["display"] as Record<string, Uuid | null> | undefined;
	if (view && display && Object.values(display).includes(cal.uuid)) {
		ctx.tx.update(view.uuid, (v) => (v["display"] = Object.fromEntries(Object.entries(display).map(([k, id]) => [k, id === cal.uuid ? null : id]))));
	}
	ctx.tx.remove(cal.uuid);
	return done;
};

// ---------------------------------------------------------------------------
// The calendar a view displays

/**
 * Which calendar the timeline, the astronomical view or the wiki shows dates in, or null for the counter.
 * Saved in view.json; one undo step like any other change.
 */
const viewSetDisplay: Handler<"view.setDisplay"> = (ctx, args) => {
	if (args.view !== "timeline" && args.view !== "astronomy" && args.view !== "wiki") throw new ArgsError("view must be timeline, astronomy or wiki");
	const calendar = args.calendar === null ? null : calendarArg(ctx, args.calendar).uuid;
	const project = ctx.store.get(ctx.store.roots.project);
	const view = project ? ctx.store.get(project["view"] as Uuid) : undefined;
	if (!view) throw new ArgsError("the project has no view");
	const display = (view["display"] as Record<string, Uuid | null> | undefined) ?? { timeline: null, astronomy: null };
	if (display[args.view] === calendar) return done;
	ctx.tx.update(view.uuid, (v) => (v["display"] = { ...display, [args.view]: calendar }));
	return done;
};

// ---------------------------------------------------------------------------
// The cursors

const viewSetCursors: Handler<"view.setCursors"> = (ctx, args) => {
	const span = timeline(ctx)["span"] as Span;
	const clamp = (t: number) => Math.min(span.max, Math.max(span.min, t));
	const next = {
		current: clamp(intArg(args.current, "current")),
		inspection: args.inspection === null ? null : clamp(intArg(args.inspection, "inspection")),
	};
	const project = ctx.store.get(ctx.store.roots.project);
	const view = project ? ctx.store.get(project["view"] as Uuid) : undefined;
	if (!view) throw new ArgsError("the project has no view");
	const was = view["cursors"] as typeof next;
	if (was.current === next.current && was.inspection === next.inspection) return done;
	ctx.tx.update(view.uuid, (v) => (v["cursors"] = next));
	return done;
};

// ---------------------------------------------------------------------------
// Events

function eventArg(ctx: CommandContext, id: unknown): Entity {
	const uuid = uuidArg(id, "event");
	const e = ctx.store.get(uuid);
	if (e?.type !== "event") throw new ArgsError(`${uuid} is not an event`);
	return e;
}

function pointArg(v: unknown, name: string): TimePoint {
	const r = validateFragment("objects/time-point.schema.json", v);
	if (!r.ok) throw new ArgsError(`${name} is not a time point: it ${r.message}`);
	return structuredClone(v) as TimePoint;
}

function nameArg(v: unknown): string {
	const name = stringArg(v, "name").trim();
	if (name === "") throw new ArgsError("an event needs a name");
	return name;
}

function tagsArg(v: unknown): string[] {
	if (!Array.isArray(v)) throw new ArgsError("tags must be a list");
	const out: string[] = [];
	for (const t of v) {
		const tag = stringArg(t, "tag").trim();
		if (tag !== "" && !out.includes(tag)) out.push(tag);
	}
	return out;
}

/** Applies the optional detail fields to an event copy. */
function applyDetails(e: Record<string, unknown>, args: { category?: unknown; tags?: unknown; description?: unknown }): void {
	if (args.category !== undefined) {
		const c = stringArg(args.category, "category").trim();
		if (c === "") delete e["category"];
		else e["category"] = c;
	}
	if (args.tags !== undefined) e["tags"] = tagsArg(args.tags);
	if (args.description !== undefined) e["description"] = stringArg(args.description, "description");
}

/** A point entered here must keep its exact instants within the span (docs/format/calendars/timeline.md). */
function spanProblem(ctx: CommandContext, ...points: TimePoint[]): Outcome | null {
	const span = timeline(ctx)["span"] as Span;
	if (!points.some((p) => pointOutside(p, span))) return null;
	return reject("outsideSpan", "That moment is outside the timeline. Choose Past or Future, or widen the timeline's span first.");
}

/**
 * Move bindings aren't cascaded yet (docs/requirements/bindings.md#modes), so the point one hangs
 * from can't change: its dependent would be left behind.
 */
function anchorProblem(ctx: CommandContext, event: Entity, field: "start" | "end"): Outcome | null {
	type Ref = { event: Uuid; point: "start" | "end" };
	const moving = [...ctx.store.ofType("binding")].filter((b) => {
		const anchor = b["anchor"] as Ref;
		return b["mode"] === "move" && anchor.event === event.uuid && anchor.point === field;
	});
	if (moving.length === 0) return null;
	const dependents = moving.map((b) => (b["dependent"] as Ref).event);
	const names = [...new Set(dependents.map((u) => nameOf(ctx.store, u)))].join(", ");
	return reject("unsupported", `The ${field} of ${String(event["name"])} can't be changed yet: a move binding ties ${names} to it, and moving bound events isn't supported.`, [event.uuid, ...moving.map((b) => b.uuid)]);
}

const eventCreate: Handler<"event.create"> = (ctx, args) => {
	const uuid = ctx.newUuid();
	const start = pointArg(args.start, "start");
	const end = pointArg(args.end, "end");
	const outside = spanProblem(ctx, start, end);
	if (outside) return outside;
	const e: Entity = {
		uuid,
		type: "event",
		version: { ...CURRENT_VERSION },
		name: nameArg(args.name),
		kind: "general",
		start,
		end,
		description: "",
		tags: [],
		participants: [],
		places: [],
	};
	applyDetails(e, args);
	ctx.tx.put(e);
	return { kind: "done", created: [uuid] };
};

function setPoint(field: "start" | "end"): Handler<"event.setStart" | "event.setEnd"> {
	return (ctx, args) => {
		const e = eventArg(ctx, args.event);
		const point = pointArg(args.point, "point");
		if (JSON.stringify(point) === JSON.stringify(e[field])) return done;
		const problem = spanProblem(ctx, point) ?? anchorProblem(ctx, e, field);
		if (problem) return problem;
		ctx.tx.update(e.uuid, (c) => (c[field] = point));
		return done;
	};
}

const eventSetName: Handler<"event.setName"> = (ctx, args) => {
	const e = eventArg(ctx, args.event);
	const name = nameArg(args.name);
	if (name === e["name"]) return done;
	ctx.tx.update(e.uuid, (c) => (c["name"] = name));
	return done;
};

const eventSetDetails: Handler<"event.setDetails"> = (ctx, args) => {
	const e = eventArg(ctx, args.event);
	const copy = structuredClone(e);
	applyDetails(copy, args);
	if (JSON.stringify(copy) === JSON.stringify(e)) return done;
	ctx.tx.put(copy);
	return done;
};

const eventDelete: Handler<"event.delete"> = (ctx, args) => {
	const e = eventArg(ctx, args.event);
	// timeline-system.md#births-and-deaths: deleting a birth or death sets it to unknown.
	if (e["kind"] === "birth" || e["kind"] === "death") {
		const unknown = { state: "unknown" };
		ctx.tx.update(e.uuid, (c) => {
			c["start"] = unknown;
			c["end"] = unknown;
		});
		return done;
	}
	if (e["recurrence"] !== undefined) {
		return reject("unsupported", "This event is an instance of a recurring event. Deleting instances isn't supported yet.", [e.uuid]);
	}
	const bounded = [...ctx.store.ofType("relationship")].filter((r) => (["start", "end"] as const).some((k) => (r[k] as { event?: Uuid } | null)?.event === e.uuid));
	const eras = [...ctx.store.ofType("calendar")].filter((c) => {
		const yn = c["yearNumbering"] as { kind: string; boundaries?: { event: Uuid }[] };
		return yn.kind === "eras" && (yn.boundaries ?? []).some((b) => b.event === e.uuid);
	});
	const bindings = [...ctx.store.ofType("binding")].filter((b) => (["anchor", "dependent"] as const).some((k) => (b[k] as { event?: Uuid } | undefined)?.event === e.uuid));
	const affected = [...bounded, ...eras, ...bindings];
	if (affected.length > 0 && !ctx.confirmed("clearBounds")) {
		const parts: string[] = [];
		if (bounded.length > 0) parts.push(`it bounds ${bounded.map((r) => nameOf(ctx.store, r.uuid)).join(", ")}; those bounds will be cleared`);
		if (eras.length > 0) parts.push(`it begins an era in ${eras.map((c) => String(c["name"])).join(", ")}; that era will be removed`);
		if (bindings.length > 0) parts.push(`${bindings.length} binding${bindings.length === 1 ? "" : "s"} tied to it will be deleted`);
		return confirm("clearBounds", affected.map((a) => a.uuid), `${String(e["name"])}: ${parts.join("; ")}.`);
	}
	for (const r of bounded) {
		ctx.tx.update(r.uuid, (c) => {
			for (const k of ["start", "end"] as const) if ((c[k] as { event?: Uuid } | null)?.event === e.uuid) c[k] = null;
		});
	}
	for (const cal of eras) {
		ctx.tx.update(cal.uuid, (c) => {
			const yn = c["yearNumbering"] as { kind: string; boundaries: { event: Uuid }[]; before?: string };
			const left = yn.boundaries.filter((b) => b.event !== e.uuid);
			// Named eras need at least one boundary; with none left the years show astronomically.
			c["yearNumbering"] = left.length > 0 ? { ...yn, boundaries: left } : { kind: "astronomical" };
		});
	}
	for (const b of bindings) ctx.tx.remove(b.uuid);
	// Its article becomes a generic article under the event's name.
	const articleId = e["article"] as Uuid | undefined;
	const article = articleId === undefined ? undefined : ctx.store.get(articleId);
	if (article?.type === "article" && article["subject"] === e.uuid) {
		ctx.tx.update(article.uuid, (a) => {
			delete a["subject"];
			a["title"] = e["name"];
		});
	}
	ctx.tx.remove(e.uuid);
	return done;
};

export const timelineCommands: { [N in TimelineCommand]: Handler<N> } = {
	"timeline.setSpan": timelineSetSpan,
	"calendar.create": calendarCreate,
	"calendar.edit": calendarEdit,
	"calendar.delete": calendarDelete,
	"view.setDisplay": viewSetDisplay,
	"view.setCursors": viewSetCursors,
	"event.create": eventCreate,
	"event.setStart": setPoint("start"),
	"event.setEnd": setPoint("end"),
	"event.setName": eventSetName,
	"event.setDetails": eventSetDetails,
	"event.delete": eventDelete,
};
