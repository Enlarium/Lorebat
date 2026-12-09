// Calendar edits after data exists: docs/format/calendars.md#editing-a-calendar.
//
// Keep labels maps every stored exact day so it shows the same date in the edited calendar as
// before. Range shrink turns exact days outside the timeline's span into indeterminate ones.
// Both write through a transaction and never touch the store directly.
import type { TimePoint, Uuid } from "@lorebat/protocol";
import {
	LUNAR,
	LUNISOLAR,
	NEAREST,
	OK,
	ON_OR_AFTER,
	ON_OR_BEFORE,
	SOLAR,
	cycleOf,
	dayToDate,
	monthLength,
	monthStart,
	snapEpoch,
	type CompiledCalendar,
} from "../kernels/calendar/index.js";
import type { Solution } from "../kernels/orbits/index.js";
import type { Entity } from "../io/load.js";
import { calendarCycles } from "./cycles.js";
import type { Store, Transaction } from "./store.js";

export type DayMap = (day: number) => number;

interface Span {
	minDay: number;
	maxDay: number;
}

/**
 * The keep-labels mapping from `oldC` to `newC`, whose months are matched by id. A day the old
 * table doesn't hold is left alone. A year the new table doesn't hold maps just outside the
 * span, so the range-shrink check sees it.
 */
export function labelMap(oldC: CompiledCalendar, oldIds: readonly Uuid[], newC: CompiledCalendar, newIds: readonly Uuid[]): DayMap {
	const newIndex = new Map(newIds.map((id, i) => [id, i]));
	const date = [0, 0, 0];
	/** The last real day of new month `m` in year y, or of the days before it when it has none. */
	const endOf = (y: number, m: number): number => monthStart(newC, y, m) + Math.max(0, monthLength(newC, y, m)) - 1;
	return (day) => {
		if (dayToDate(oldC, day, date) !== OK) return day;
		const [y, m, d] = date as [number, number, number];
		if (y < newC.firstYear) return newC.spanMin - 1;
		if (y >= newC.firstYear + newC.years) return newC.spanMax + 1;
		const nm = newIndex.get(oldIds[m]!);
		if (nm !== undefined) {
			const len = monthLength(newC, y, nm);
			// A month with no days this year falls back to the last real day before it.
			return len > 0 ? monthStart(newC, y, nm) + Math.min(d, len) - 1 : monthStart(newC, y, nm) - 1;
		}
		// A deleted month: the end of the nearest earlier month of the old order that still exists.
		for (let k = m - 1; k >= 0; k--) {
			const earlier = newIndex.get(oldIds[k]!);
			if (earlier !== undefined) return endOf(y, earlier);
		}
		return monthStart(newC, y, 0) - 1;
	};
}

// ---------------------------------------------------------------------------
// Time points

export function mapPoint(p: TimePoint, f: DayMap): TimePoint {
	if (p.state === "exact") return { state: "exact", day: f(p.day) };
	if (p.state === "bounded") {
		const end = (e: typeof p.start) => (e.state === "exact" ? { state: "exact" as const, day: f(e.day) } : e);
		return { state: "bounded", start: end(p.start), end: end(p.end) };
	}
	return p;
}

/** Whether any exact day of the point lies outside the span. */
export function pointOutside(p: TimePoint | undefined, span: Span): boolean {
	if (!p) return false;
	if (p.state === "exact") return p.day < span.minDay || p.day > span.maxDay;
	if (p.state === "bounded") return pointOutside(p.start, span) || pointOutside(p.end, span);
	return false;
}

/** The point with exact days outside the span made indeterminate. */
export function clampPoint(p: TimePoint, span: Span): TimePoint {
	const one = (e: { state: "exact"; day: number } | { state: "indeterminate"; dir: "past" | "future" }) =>
		e.state === "exact" && e.day < span.minDay ? { state: "indeterminate" as const, dir: "past" as const } : e.state === "exact" && e.day > span.maxDay ? { state: "indeterminate" as const, dir: "future" as const } : e;
	if (p.state === "exact") return one(p);
	if (p.state === "bounded") {
		const start = one(p.start);
		const end = one(p.end);
		if (start.state === "indeterminate" && end.state === "indeterminate" && start.dir === end.dir) return start;
		return { state: "bounded", start, end };
	}
	return p;
}

// ---------------------------------------------------------------------------
// Where days are stored

type PointEdit = (p: TimePoint) => TimePoint;

interface RecurrenceOverride {
	expectedDay: number;
	patch?: { start?: TimePoint; end?: TimePoint };
}

/** Applies `edit` to every stored time point, and `dayEdit` to every bare stored day. */
function editStoredDays(tx: Transaction, store: Store, edit: PointEdit, dayEdit: DayMap | null, view: Uuid | undefined): void {
	const changed = <T>(a: T, b: T) => JSON.stringify(a) !== JSON.stringify(b);
	for (const e of [...store.ofType("event")]) {
		const start = edit(e["start"] as TimePoint);
		const end = edit(e["end"] as TimePoint);
		if (changed(start, e["start"]) || changed(end, e["end"])) {
			tx.update(e.uuid, (c) => {
				c["start"] = start;
				c["end"] = end;
			});
		}
	}
	for (const r of [...store.ofType("recurrence")]) {
		const copy = structuredClone(r);
		if (dayEdit) {
			// The start must stay exact: it is a bare day here, mapped but never made indeterminate.
			const s = copy["start"] as { state: "exact"; day: number };
			s.day = dayEdit(s.day);
		}
		const endField = copy["end"] as { type: string; point?: TimePoint };
		if (endField.type === "timePoint" && endField.point) endField.point = edit(endField.point);
		const overrides = [...Object.values((copy["overrides"] as Record<string, RecurrenceOverride> | undefined) ?? {}), ...((copy["detached"] as RecurrenceOverride[] | undefined) ?? [])];
		for (const o of overrides) {
			if (dayEdit) o.expectedDay = dayEdit(o.expectedDay);
			if (o.patch?.start) o.patch.start = edit(o.patch.start);
			if (o.patch?.end) o.patch.end = edit(o.patch.end);
		}
		// TODO: re-snap the recurrence's start and instance 0 once the recurrence kernel exists
		// (docs/format/calendars.md "Re-snap").
		if (changed(copy, r)) tx.put(copy);
	}
	if (view && dayEdit) {
		const v = store.get(view);
		const cursors = v?.["cursors"] as { current: number; inspection: number | null } | undefined;
		if (v && cursors) {
			const next = { current: dayEdit(cursors.current), inspection: cursors.inspection === null ? null : dayEdit(cursors.inspection) };
			if (changed(next, cursors)) tx.update(v.uuid, (c) => (c["cursors"] = next));
		}
	}
}

/** Keep labels: maps every stored exact day, and the epochs of the other calendars. */
export function remapProject(tx: Transaction, store: Store, edited: Uuid, map: DayMap, timeline: Entity, sky: Solution): void {
	const project = store.get(store.roots.project);
	editStoredDays(tx, store, (p) => mapPoint(p, map), map, project?.["view"] as Uuid | undefined);
	for (const id of (timeline["calendars"] as Uuid[]) ?? []) {
		if (id === edited) continue;
		const cal = store.get(id);
		if (cal?.type !== "calendar") continue;
		const day = map(cal["epochDay"] as number);
		const epochDay = cal["intercalation"] === "mean" && cal["align"] !== "manual" ? (snapForward(cal, sky, day) ?? day) : day;
		if (epochDay !== cal["epochDay"]) tx.update(id, (c) => (c["epochDay"] = epochDay));
	}
}

/** A cycle-aligned calendar's next valid epoch on or after `day`, with the cycles of `sky`, or null. */
export function snapForward(cal: Entity, sky: Solution, day: number): number | null {
	const cycles = calendarCycles(cal, sky);
	if (!cycles.ok) return null;
	const kind = cal["kind"] === "solar" ? SOLAR : cal["kind"] === "lunar" ? LUNAR : LUNISOLAR;
	const sun = cycles.sun ? cycleOf(cycles.sun.epochDay, cycles.sun.epochNano, cycles.sun.lengthNano) : null;
	const moon = cycles.moon ? cycleOf(cycles.moon.epochDay, cycles.moon.epochNano, cycles.moon.lengthNano) : null;
	const governing = kind === SOLAR ? sun : moon;
	if (!governing) return null;
	const rule = cal["yearStart"] === "nearest" ? NEAREST : cal["yearStart"] === "onOrBefore" ? ON_OR_BEFORE : ON_OR_AFTER;
	return snapEpoch(kind, governing, sun, rule, day)?.epochDay ?? null;
}

/** The entities holding an exact day outside the span. */
export function outsideSpan(store: Store, span: Span): Uuid[] {
	const out: Uuid[] = [];
	for (const e of store.ofType("event")) {
		if (pointOutside(e["start"] as TimePoint, span) || pointOutside(e["end"] as TimePoint, span)) out.push(e.uuid);
	}
	for (const r of store.ofType("recurrence")) {
		const end = r["end"] as { type: string; point?: TimePoint };
		const overrides = [...Object.values((r["overrides"] as Record<string, RecurrenceOverride> | undefined) ?? {}), ...((r["detached"] as RecurrenceOverride[] | undefined) ?? [])];
		if (pointOutside(r["start"] as TimePoint, span) || pointOutside(end.point, span) || overrides.some((o) => pointOutside(o.patch?.start, span) || pointOutside(o.patch?.end, span))) out.push(r.uuid);
	}
	return out;
}

/**
 * Range shrink, once confirmed: exact days outside the span become indeterminate, a bounded point
 * whose ends collapse becomes that indeterminate point, and the cursors are clamped into the span.
 * A recurrence's start stays as it is: it must be exact (recurrence.invalid until fixed).
 */
export function applySpanShrink(tx: Transaction, store: Store, span: Span): void {
	const project = store.get(store.roots.project);
	const clamp: DayMap = (d) => Math.min(span.maxDay, Math.max(span.minDay, d));
	editStoredDays(tx, store, (p) => clampPoint(p, span), null, undefined);
	const view = store.get(project?.["view"] as Uuid);
	const cursors = view?.["cursors"] as { current: number; inspection: number | null } | undefined;
	if (view && cursors) {
		const next = { current: clamp(cursors.current), inspection: cursors.inspection === null ? null : clamp(cursors.inspection) };
		if (next.current !== cursors.current || next.inspection !== cursors.inspection) tx.update(view.uuid, (c) => (c["cursors"] = next));
	}
}
