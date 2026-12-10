// Changes to the bodies that move calendars (docs/format/calendars.md#editing-a-calendar).
//
// A calendar's year and month come from the bodies it names, and its day from the world it is
// kept on, so a change to a body can change the day of any calendar and the cycles a mean calendar
// follows. Either changes the date stored instants show, so it is a calendar edit, and `mode`
// applies as in calendar.edit: cycle-aligned calendars are re-snapped forward to an instant of
// their new cycles, and keep labels keeps the dates of the first calendar that moved, in the
// timeline's order; the others keep their instants.
import type { CalendarEditMode, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import type { Solution } from "../kernels/orbits/index.js";
import { astronomy } from "../model/bodies.js";
import { compileEntity, timelineOf, type Span } from "../model/calendars.js";
import { applySpanShrink, instantLabelMap, outsideSpan, remapProject, snapForward } from "../model/calendar-edit.js";
import { calendarCycles } from "../model/cycles.js";
import { nameOf } from "../model/names.js";
import { ArgsError, confirm, done, reject, type CommandContext, type Outcome } from "../commands.js";

function calendarsOf(ctx: CommandContext, t: Entity): Entity[] {
	return (t["calendars"] as Uuid[]).map((id) => ctx.store.get(id)).filter((c): c is Entity => c?.type === "calendar");
}

/** The first calendar of the timeline that can't be computed, or null. */
export function brokenCalendar(ctx: CommandContext, t: Entity): { id: Uuid; message: string } | null {
	const sky = astronomy(ctx.store);
	for (const cal of calendarsOf(ctx, t)) {
		const r = compileEntity(cal, t, sky);
		if (!r.ok) return { id: cal.uuid, message: `${String(cal["name"])} can't be computed: ${r.message}` };
	}
	return null;
}

/**
 * Range shrink (docs/format/calendars.md#editing-a-calendar): asks shrinkRange when exact days lie
 * outside the span, and once confirmed makes them indeterminate and clamps the cursors.
 */
export function shrinkTo(ctx: CommandContext, span: Span, lead: string): Outcome | null {
	const outside = outsideSpan(ctx.store, span);
	if (outside.length > 0 && !ctx.confirmed("shrinkRange")) {
		const names = outside.slice(0, 5).map((u) => nameOf(ctx.store, u));
		const more = outside.length > 5 ? ` and ${outside.length - 5} more` : "";
		return confirm("shrinkRange", outside, `${lead} ${names.join(", ")}${more} outside the timeline. They will become indeterminate past or future.`);
	}
	applySpanShrink(ctx.tx, ctx.store, span);
	return null;
}

export function modeArg(v: unknown): CalendarEditMode | undefined {
	if (v === undefined || v === null) return undefined;
	if (v !== "keepMoments" && v !== "keepLabels") throw new ArgsError("mode must be keepMoments or keepLabels");
	return v;
}

/** The sky, and every calendar's day length and cycles, before a change. */
export interface SkyBefore {
	sky: Solution;
	days: Map<Uuid, number | null>;
	cycles: Map<Uuid, string>;
}

function cyclesKey(c: ReturnType<typeof calendarCycles>): string {
	return JSON.stringify(c.ok ? { sun: c.sun, moon: c.moon } : c);
}

export function skyBefore(ctx: CommandContext): SkyBefore {
	const sky = astronomy(ctx.store);
	const t = timelineOf(ctx.store);
	const days = new Map<Uuid, number | null>();
	const cycles = new Map<Uuid, string>();
	if (t) {
		for (const cal of calendarsOf(ctx, t)) {
			const c = calendarCycles(cal, sky);
			days.set(cal.uuid, c.ok ? c.clock.dayNs : null);
			cycles.set(cal.uuid, cyclesKey(c));
		}
	}
	return { sky, days, cycles };
}

/**
 * After a change to the bodies is in the transaction: refuses it when a calendar can no longer
 * follow its bodies, and treats it as a calendar edit of every calendar whose day changed and every
 * mean calendar whose cycles moved. Without `mode`, such a change is refused with needsMode, so the
 * client can ask which to keep and send it again.
 */
export function settleSky(ctx: CommandContext, before: SkyBefore, mode: CalendarEditMode | undefined): Outcome {
	const t = timelineOf(ctx.store);
	if (!t) return done;
	const sky = astronomy(ctx.store);
	const moved: Entity[] = [];
	for (const cal of calendarsOf(ctx, t)) {
		const c = calendarCycles(cal, sky);
		if (!c.ok) return reject("invalidCalendar", `${String(cal["name"])} couldn't be computed after this: it ${c.message}.`, [cal.uuid]);
		const dayMoved = before.days.get(cal.uuid) !== c.clock.dayNs;
		const cyclesMoved = cal["intercalation"] === "mean" && cyclesKey(c) !== before.cycles.get(cal.uuid);
		if (dayMoved || cyclesMoved) moved.push(cal);
	}
	if (moved.length > 0 && mode === undefined) {
		const names = moved.map((c) => String(c["name"]));
		return reject("needsMode", `This changes the day, year or month of ${names.join(", ")}, so moments already on the timeline can keep their dates or their place.`, moved.map((c) => c.uuid));
	}
	const mean = moved.filter((c) => c["intercalation"] === "mean");
	const anchor = mode === "keepLabels" ? moved[0] : undefined;
	const oldTables = anchor ? compileEntity(anchor, t, before.sky) : null;
	if (oldTables && !oldTables.ok) return reject("invalidCalendar", `${String(anchor!["name"])} as stored can't be computed, so its labels can't be kept: ${oldTables.message}.`, [anchor!.uuid]);

	const resnap = (cal: Entity): Outcome | null => {
		if (cal["intercalation"] !== "mean" || cal["align"] === "manual") return null;
		const epoch = snapForward(cal, sky, cal["epoch"] as number);
		if (epoch === null) return reject("invalidCalendar", `${String(cal["name"])} finds no day to start on with its new cycles.`, [cal.uuid]);
		if (epoch !== cal["epoch"]) ctx.tx.update(cal.uuid, (c) => (c["epoch"] = epoch));
		return null;
	};
	if (anchor && oldTables?.ok) {
		const failed = resnap(anchor);
		if (failed) return failed;
		const now = ctx.store.get(anchor.uuid)!;
		const newTables = compileEntity(now, t, sky);
		if (!newTables.ok) return reject("invalidCalendar", `${String(anchor["name"])} can't be computed with its new cycles: ${newTables.message}.`, [anchor.uuid]);
		const ids = (e: Entity) => (e["months"] as { id: Uuid }[]).map((m) => m.id);
		// Maps every stored instant, and the epochs of the other calendars (re-snapping aligned ones).
		remapProject(ctx.tx, ctx.store, anchor.uuid, instantLabelMap(oldTables, ids(anchor), newTables, ids(now)), t, sky);
	} else {
		for (const cal of mean) {
			const failed = resnap(cal);
			if (failed) return failed;
		}
	}
	const broken = brokenCalendar(ctx, t);
	if (broken) return reject("invalidCalendar", `After this, ${broken.message}.`, [broken.id]);
	if (anchor) return shrinkTo(ctx, t["span"] as Span, "Keeping labels moves dates in") ?? done;
	return done;
}
