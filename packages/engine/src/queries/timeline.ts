// timeline.info and timeline.window: docs/app/queries.md#catalog and
// docs/timeline/view.md.
//
// Clustering and sub-columns are computed over a strand's whole sequence of events, not only
// the window, so scrolling never moves an event to another column. Layouts are cached per
// revision and arguments.
import type { FilterExpr, PointGlyph, StrandWindow, TimelineInfo, TimelineWindow, TimelineWindowArgs, Uuid, WindowCluster, WindowItem } from "@lorebat/protocol";
import { validateFragment } from "../io/schema.js";
import { clusterPoints, mergeRanges, packColumns } from "../kernels/intervals/index.js";
import { isSentinel, middle } from "../kernels/timepoint/index.js";
import { astronomy } from "../model/bodies.js";
import { calendarEntry, calendarIds, timelineOf } from "../model/calendars.js";
import { monthOf, yearOf, type PhysicalCycle } from "../model/cycles.js";
import { daySeconds } from "../kernels/time/index.js";
import { countSet, describeFilter, evaluateFilter, type EventSet } from "../model/filter.js";
import { timelineIndex, type TimelineIndex } from "../model/indexes.js";
import { high, low, type TimePoint } from "../model/points.js";
import type { Store } from "../model/store.js";
import { ArgsError } from "../wiki/commands.js";
import { wikiCalendarId } from "../wiki/values.js";

const MAX_STRANDS = 4;

interface Unit {
	lo: number;
	hi: number;
	column: number;
	/** An event handle, or -1 for a cluster. */
	handle: number;
	members: number[] | null;
}

interface StrandLayout {
	set: EventSet;
	shown: number;
	unknown: number;
	units: Unit[];
}

function root(store: Store, field: "view" | "settings") {
	const project = store.get(store.roots.project);
	return project ? store.get(project[field] as Uuid) : undefined;
}

export function timelineInfo(store: Store): TimelineInfo {
	const timeline = timelineOf(store);
	const view = root(store, "view");
	const settings = root(store, "settings");
	const span = (timeline?.["span"] as { min: number; max: number } | undefined) ?? { min: 0, max: 0 };
	const sky = astronomy(store);
	const calendars: TimelineInfo["calendars"] = [];
	for (const id of calendarIds(store)) {
		const e = calendarEntry(store, id);
		if (!e) continue;
		const t = e.view.tables;
		const day = daySeconds(e.view.clock);
		const meanYear = ((t.yearStart[t.years]! - t.yearStart[0]!) / t.years) * day;
		const monthsPerYear = (t.monthsBefore[t.years]! - t.monthsBefore[0]!) / t.years;
		const cal = store.get(id)!;
		const body = (cal["body"] as Uuid | undefined) ?? null;
		const satellite = (cal["satellite"] as Uuid | undefined) ?? null;
		const seconds = (c: PhysicalCycle | string | null) => (c === null || typeof c === "string" ? null : c.period);
		calendars.push({
			id,
			name: e.view.names.calendarName,
			key: e.key,
			mean: cal["intercalation"] === "mean",
			body,
			satellite,
			day,
			year: seconds(body === null ? null : yearOf(sky, body)),
			month: seconds(satellite === null ? null : monthOf(sky, satellite, body)),
			meanYear,
			meanMonth: meanYear / Math.max(1, monthsPerYear),
			week: t.weekdays,
		});
	}
	const globalFilter = (view?.["globalFilter"] as FilterExpr | null | undefined) ?? null;
	const strands = ((view?.["strands"] as { filter: FilterExpr | null }[] | undefined) ?? [{ filter: null }]).map((s) => ({ filter: s.filter, label: describeFilter(store, s.filter) }));
	const cursors = (view?.["cursors"] as TimelineInfo["cursors"] | undefined) ?? { current: 0, inspection: null };
	// A display calendar that is gone shows the counter.
	const stored = (view?.["display"] as Partial<TimelineInfo["display"]> | undefined) ?? {};
	const shown = (id: Uuid | null | undefined) => (typeof id === "string" && calendars.some((c) => c.id === id) ? id : null);
	const display = { timeline: shown(stored.timeline), astronomy: shown(stored.astronomy), wiki: shown(wikiCalendarId(view)) };

	const index = timelineIndex(store);
	let min = Infinity;
	let max = -Infinity;
	for (const h of index.byLo) {
		for (const d of [index.lo[h]!, index.hi[h]!]) {
			if (isSentinel(d)) continue;
			min = Math.min(min, d);
			max = Math.max(max, d);
		}
	}
	return {
		span: { min: span.min, max: span.max },
		calendars,
		display,
		globalFilter,
		globalLabel: globalFilter === null ? null : describeFilter(store, globalFilter),
		strands,
		cursors: { current: cursors.current, inspection: cursors.inspection },
		locked: settings?.["locked"] !== false,
		snap: settings?.["snap"] !== false,
		extent: min <= max ? { min, max } : null,
	};
}

function checkFilter(f: unknown, what: string): FilterExpr | null {
	if (f === null || f === undefined) return null;
	const v = validateFragment("objects/filter-expr.schema.json", f);
	if (!v.ok) throw new ArgsError(`${what} ${v.message.replace(/^fails its schema: the file/, "is not a filter expression")}`);
	return f as FilterExpr;
}

function checkArgs(raw: Partial<TimelineWindowArgs>): TimelineWindowArgs {
	const { from, to, resolution } = raw;
	if (typeof from !== "number" || typeof to !== "number" || !Number.isFinite(from) || !Number.isFinite(to) || from > to) throw new ArgsError("from and to must be instants, from <= to");
	if (typeof resolution !== "number" || !Number.isInteger(resolution) || resolution < 1) throw new ArgsError("resolution must be an integer of at least 1");
	const minClusterSize = raw.minClusterSize ?? 2;
	if (!Number.isInteger(minClusterSize) || minClusterSize < 2) throw new ArgsError("minClusterSize must be an integer of at least 2");
	if (!Array.isArray(raw.strands) || raw.strands.length < 1 || raw.strands.length > MAX_STRANDS) throw new ArgsError(`strands must list 1 to ${MAX_STRANDS} strands`);
	const strands = raw.strands.map((s, i) => {
		const expanded = s?.expanded ?? [];
		if (!Array.isArray(expanded) || expanded.some((r) => !Array.isArray(r) || r.length !== 2 || typeof r[0] !== "number" || typeof r[1] !== "number" || r[0] > r[1])) {
			throw new ArgsError(`strand ${i} has expanded ranges that are not [lo, hi] instant pairs`);
		}
		return { filter: checkFilter(s?.filter, `strand ${i}'s filter`), expanded };
	});
	return { from, to, resolution, minClusterSize, globalFilter: checkFilter(raw.globalFilter, "globalFilter"), strands };
}

/** Layouts at the current revision, by arguments; dropped when the revision changes. */
function layoutCache(store: Store): Map<string, StrandLayout> {
	const hit = store.cache.get("timeline.layouts");
	if (hit && hit.revision === store.revision) return hit.value as Map<string, StrandLayout>;
	const map = new Map<string, StrandLayout>();
	store.cache.set("timeline.layouts", { revision: store.revision, value: map });
	return map;
}

const MAX_LAYOUTS = 64;

function strandLayout(store: Store, index: TimelineIndex, global: FilterExpr | null, filter: FilterExpr | null, expanded: [number, number][], resolution: number, minSize: number): StrandLayout {
	const cache = layoutCache(store);
	const key = JSON.stringify([global, filter, expanded, resolution, minSize]);
	const hit = cache.get(key);
	if (hit) return hit;

	const set = evaluateFilter(store, global);
	const own = evaluateFilter(store, filter);
	for (let i = 0; i < set.length; i++) set[i]! &= own[i]!;
	const shown = countSet(set.map((v, h) => v & index.displayable[h]!));
	const unknown = countSet(set) - shown;

	const seq: number[] = [];
	for (const h of index.byLo) if (set[h]) seq.push(h);
	const n = seq.length;
	const lo = Float64Array.from(seq, (h) => index.lo[h]!);
	const hi = Float64Array.from(seq, (h) => index.hi[h]!);
	const group = new Int32Array(n);
	clusterPoints(lo, hi, n, resolution, minSize, mergeRanges(expanded), group);

	const units: Unit[] = [];
	const clusterUnit = new Map<number, Unit>();
	for (let i = 0; i < n; i++) {
		const g = group[i]!;
		if (g < 0) {
			units.push({ lo: lo[i]!, hi: hi[i]!, column: 0, handle: seq[i]!, members: null });
			continue;
		}
		const u = clusterUnit.get(g);
		if (u) {
			u.hi = Math.max(u.hi, hi[i]!);
			u.members!.push(seq[i]!);
		} else {
			const unit: Unit = { lo: lo[i]!, hi: hi[i]!, column: 0, handle: -1, members: [seq[i]!] };
			clusterUnit.set(g, unit);
			units.push(unit);
		}
	}
	const columns = new Int32Array(units.length);
	packColumns(
		Float64Array.from(units, (u) => u.lo),
		Float64Array.from(units, (u) => u.hi),
		units.length,
		resolution,
		columns,
	);
	units.forEach((u, i) => (u.column = columns[i]!));

	const layout: StrandLayout = { set, shown, unknown, units };
	if (cache.size >= MAX_LAYOUTS) cache.delete(cache.keys().next().value!);
	cache.set(key, layout);
	return layout;
}

function glyph(p: TimePoint | undefined): PointGlyph {
	if (p?.state === "exact") return { kind: "exact", t: p.t };
	if (p?.state === "indeterminate") return { kind: "indeterminate", dir: p.dir };
	const lo = low(p);
	const hi = high(p);
	const mid = middle(lo, hi);
	return { kind: "bounded", lo, hi, mid: Number.isNaN(mid) ? null : mid };
}

function innerInstants(g: PointGlyph, out: number[]): void {
	if (g.kind === "exact") out.push(g.t);
	else if (g.kind === "bounded") {
		for (const d of [g.lo, g.hi]) if (!isSentinel(d)) out.push(d);
		if (g.mid !== null) out.push(g.mid);
	}
}

export function timelineWindow(store: Store, raw: Partial<TimelineWindowArgs>): TimelineWindow {
	const args = checkArgs(raw);
	const index = timelineIndex(store);
	const snapInstants: number[] = [];
	const glyphsOf = (h: number) => {
		const e = index.events[h]!;
		const start = glyph(e["start"] as TimePoint);
		const endG = glyph(e["end"] as TimePoint);
		return { start, end: JSON.stringify(endG) === JSON.stringify(start) ? null : endG };
	};
	const strands: StrandWindow[] = args.strands.map((s) => {
		const layout = strandLayout(store, index, args.globalFilter, s.filter, s.expanded, args.resolution, args.minClusterSize ?? 2);
		const items: WindowItem[] = [];
		const clusters: WindowCluster[] = [];
		let columns = 0;
		for (const u of layout.units) {
			if (u.hi < args.from || u.lo > args.to) continue;
			columns = Math.max(columns, u.column + 1);
			const handles = u.members ?? [u.handle];
			for (const h of handles) {
				const g = glyphsOf(h);
				innerInstants(g.start, snapInstants);
				if (g.end) innerInstants(g.end, snapInstants);
				if (u.members) continue;
				const e = index.events[h]!;
				items.push({
					event: e.uuid,
					name: String(e["name"] ?? ""),
					eventKind: (e["kind"] as WindowItem["eventKind"] | undefined) ?? "general",
					lo: u.lo,
					hi: u.hi,
					column: u.column,
					start: g.start,
					end: g.end,
				});
			}
			if (u.members) clusters.push({ lo: u.lo, hi: u.hi, count: u.members.length, column: u.column, events: u.members.map((h) => index.events[h]!.uuid) });
		}
		return { shown: layout.shown, unknown: layout.unknown, columns, items, clusters };
	});
	const snaps = [...new Set(snapInstants.filter((d) => d >= args.from && d <= args.to))].sort((a, b) => a - b);
	return { from: args.from, to: args.to, resolution: args.resolution, strands, snaps };
}
