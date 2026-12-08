// Structured panels: docs/design/wiki.md#structured-panels.
//
// Draft: the panel lists the subject's full history, but dates are shown as raw day numbers
// and nothing is marked at the cursor yet. Both need the calendar kernels, which don't exist.
import type { EntityTypeName, PanelItem, PanelRow, PanelSection, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import type { Store } from "../model/store.js";
import { displayName, pageRef } from "../model/names.js";

type Point =
	| { state: "exact"; day: number }
	| { state: "indeterminate"; dir: "past" | "future" }
	| { state: "bounded"; start: Point; end: Point }
	| { state: "unknown" };

interface Participant {
	entity: Uuid;
	role?: string;
}

interface Bound {
	event: Uuid;
	point: "start" | "end";
}

export function buildPanel(store: Store, subject: Entity): PanelSection[] {
	switch (subject.type) {
		case "person":
			return personPanel(store, subject);
		case "place":
			return placePanel(store, subject);
		case "event":
			return eventPanel(store, subject);
		case "organization":
		case "state":
		case "language":
			return compact([section("Relationships", relationshipRows(store, subject.uuid)), section("Events", eventRows(store, participatesIn(store, subject.uuid)))]);
		default:
			return [];
	}
}

// ---------------------------------------------------------------------------

function personPanel(store: Store, person: Entity): PanelSection[] {
	const life: PanelRow[] = [];
	for (const [label, key] of [["Born", "birth"], ["Died", "death"]] as const) {
		const event = store.get(person[key] as Uuid);
		if (!event) continue;
		const items: PanelItem[] = [text(formatPoint(event["start"] as Point)), ref(store, event.uuid)];
		for (const place of (event["places"] as Uuid[] | undefined) ?? []) items.push(text("in"), ref(store, place));
		life.push({ label, items });
	}
	const lifeEvents = new Set([person["birth"], person["death"]]);
	const events = participatesIn(store, person.uuid).filter((e) => !lifeEvents.has(e.uuid));
	return compact([section("Life", life), section("Relationships", relationshipRows(store, person.uuid)), section("Events", eventRows(store, events))]);
}

function placePanel(store: Store, place: Entity): PanelSection[] {
	const parents = ((place["parents"] as { place: Uuid }[] | undefined) ?? []).map((p) => ref(store, p.place));
	const children = [...store.ofType("place")].filter((p) => ((p["parents"] as { place: Uuid }[] | undefined) ?? []).some((l) => l.place === place.uuid));
	const here = descendants(store, place.uuid);
	const events = [...store.ofType("event")].filter((e) => ((e["places"] as Uuid[] | undefined) ?? []).some((p) => here.has(p)));
	const rows: PanelRow[] = [];
	if (parents.length > 0) rows.push({ label: "Part of", items: parents });
	if (children.length > 0) rows.push({ label: "Contains", items: children.map((c) => ref(store, c.uuid)) });
	return compact([section("Place", rows), section("Events here", eventRows(store, events))]);
}

function eventPanel(store: Store, event: Entity): PanelSection[] {
	const rows: PanelRow[] = [];
	rows.push({ label: "Kind", items: [text(String(event["kind"]))] });
	if (typeof event["category"] === "string") rows.push({ label: "Category", items: [text(event["category"])] });
	const tags = (event["tags"] as string[] | undefined) ?? [];
	if (tags.length > 0) rows.push({ label: "Tags", items: tags.map(text) });
	rows.push({ label: "Start", items: [text(formatPoint(event["start"] as Point))] });
	rows.push({ label: "End", items: [text(formatPoint(event["end"] as Point))] });
	if (typeof event["subject"] === "string") rows.push({ label: "Subject", items: [ref(store, event["subject"])] });
	const participants = (event["participants"] as Participant[] | undefined) ?? [];
	if (participants.length > 0) rows.push({ label: "Participants", items: participants.flatMap((p) => withRole(store, p)) });
	const places = (event["places"] as Uuid[] | undefined) ?? [];
	if (places.length > 0) rows.push({ label: "Places", items: places.map((p) => ref(store, p)) });
	const recurrence = event["recurrence"] as { rule: Uuid } | undefined;
	if (recurrence) rows.push({ label: "Recurrence", items: [ref(store, recurrence.rule)] });
	const bounds: PanelRow[] = [];
	for (const r of store.ofType("relationship")) {
		for (const edge of ["start", "end"] as const) {
			const b = r[edge] as Bound | null;
			if (b?.event === event.uuid) bounds.push({ label: edge === "start" ? "Starts" : "Ends", items: [ref(store, r.uuid)] });
		}
	}
	return compact([section("Event", rows), section("Relationships it bounds", bounds)]);
}

// ---------------------------------------------------------------------------

function relationshipRows(store: Store, uuid: Uuid): PanelRow[] {
	const rows: PanelRow[] = [];
	for (const r of store.ofType("relationship")) {
		const ps = (r["participants"] as Participant[] | undefined) ?? [];
		if (!ps.some((p) => p.entity === uuid)) continue;
		const kind = r["kind"] === "general" ? String(r["customKind"]) : String(r["kind"]);
		const items: PanelItem[] = ps.filter((p) => p.entity !== uuid).flatMap((p) => withRole(store, p));
		const start = r["start"] as Bound | null;
		const end = r["end"] as Bound | null;
		items.push(text(start ? "from" : "from an unknown start"));
		if (start) items.push(ref(store, start.event));
		if (end) items.push(text("until"), ref(store, end.event));
		rows.push({ label: kind, items });
	}
	return rows.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

function eventRows(store: Store, events: Entity[]): PanelRow[] {
	return events
		.map((e) => ({ day: sortDay(e["start"] as Point), row: { label: formatPoint(e["start"] as Point), items: [ref(store, e.uuid)] } }))
		.sort((a, b) => a.day - b.day)
		.map((x) => x.row);
}

/** Events with `uuid` as a participant, or as subject (births and deaths). */
function participatesIn(store: Store, uuid: Uuid): Entity[] {
	return [...store.ofType("event")].filter((e) => e["subject"] === uuid || ((e["participants"] as Participant[] | undefined) ?? []).some((p) => p.entity === uuid));
}

/** A place and every place below it. Guards against loops, which checks report elsewhere. */
function descendants(store: Store, root: Uuid): Set<Uuid> {
	const children = new Map<Uuid, Uuid[]>();
	for (const p of store.ofType("place")) {
		for (const link of (p["parents"] as { place: Uuid }[] | undefined) ?? []) {
			const list = children.get(link.place) ?? [];
			list.push(p.uuid);
			children.set(link.place, list);
		}
	}
	const out = new Set<Uuid>([root]);
	const queue = [root];
	while (queue.length > 0) {
		for (const c of children.get(queue.pop()!) ?? []) {
			if (!out.has(c)) {
				out.add(c);
				queue.push(c);
			}
		}
	}
	return out;
}

/** Days as numbers until calendar formatting exists. */
export function formatPoint(p: Point | undefined): string {
	if (!p) return "unknown";
	switch (p.state) {
		case "exact":
			return `day ${p.day}`;
		case "indeterminate":
			return p.dir === "past" ? "long ago" : "far future";
		case "bounded":
			return `between ${formatPoint(p.start)} and ${formatPoint(p.end)}`;
		default:
			return "unknown";
	}
}

function sortDay(p: Point | undefined): number {
	if (!p) return Infinity;
	switch (p.state) {
		case "exact":
			return p.day;
		case "indeterminate":
			return p.dir === "past" ? -Infinity : Infinity;
		case "bounded":
			return sortDay(p.start);
		default:
			return Infinity;
	}
}

function withRole(store: Store, p: Participant): PanelItem[] {
	return p.role ? [ref(store, p.entity), text(`(${p.role})`)] : [ref(store, p.entity)];
}

function ref(store: Store, uuid: Uuid): PanelItem {
	const e = store.get(uuid);
	if (!e) return { kind: "ref", id: uuid, type: "article", name: "(missing)", page: null };
	return { kind: "ref", id: uuid, type: e.type as EntityTypeName, name: displayName(store, e), page: pageRef(store, e)?.id ?? null };
}

function text(t: string): PanelItem {
	return { kind: "text", text: t };
}

function section(heading: string, rows: PanelRow[]): PanelSection {
	return { heading, rows };
}

function compact(sections: PanelSection[]): PanelSection[] {
	return sections.filter((s) => s.rows.length > 0);
}
