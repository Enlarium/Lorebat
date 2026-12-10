// Structured panels: docs/design/wiki.md#structured-panels.
//
// Draft: the panel lists the subject's full history, but dates are shown on the counter (a
// duration from t = 0) and nothing is marked at the cursor yet. A display calendar for the wiki is
// still to come.
import type { EntityTypeName, PanelItem, PanelRow, PanelSection, Uuid } from "@lorebat/protocol";
import type { Entity } from "../io/load.js";
import type { Store } from "../model/store.js";
import { displayName, pageRef } from "../model/names.js";

import { descendants } from "../model/places.js";
import { astronomy } from "../model/bodies.js";
import { AU, COMPOSITION_LABELS, formatNumber, LIFE_STAGE_LABELS, SOLAR_LUMINOSITY, TRAIT_LABELS, typeLabel, valueOf, type BodyClass, type BodySubtype } from "../kernels/orbits/index.js";
import { sortDay, type TimePoint as Point } from "../model/points.js";
import { formatCounter, HOUR, STANDARD_DAY } from "../kernels/time/index.js";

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
		case "body":
			return bodyPanel(store, subject);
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

function bodyPanel(store: Store, body: Entity): PanelSection[] {
	const s = astronomy(store);
	const b = s.bodies.get(body.uuid);
	const dv = b?.derived;
	const cls = body["class"] as BodyClass;
	// Durations in SI units: hours, standard days of 86 400 s, and for the year also the body's own days.
	const solarDay = dv ? valueOf(dv, "solarDay") : null;
	const days = (seconds: number | null, local = false) => {
		if (seconds === null) return null;
		const si = seconds < 2 * STANDARD_DAY ? `${formatNumber(seconds / HOUR, 5)} h` : `${formatNumber(seconds / STANDARD_DAY, 6)} standard days`;
		return local && solarDay !== null && solarDay > 0 ? `${si} (${formatNumber(seconds / solarDay, 6)} local days)` : si;
	};
	const rows: PanelRow[] = [{ label: "Type", items: [text(typeLabel(cls, body["subtype"] as BodySubtype | undefined))] }];
	const parent = body["parent"];
	if (typeof parent === "string") rows.push({ label: "Orbits", items: [ref(store, parent)] });
	const children = b?.children ?? [];
	if (children.length > 0) rows.push({ label: "Orbited by", items: children.map((c) => ref(store, c)) });
	const physical: PanelRow[] = [];
	const add = (label: string, value: string | null) => {
		if (value !== null) physical.push({ label, items: [text(value)] });
	};
	if (dv) {
		const v = (id: Parameters<typeof valueOf>[1]) => valueOf(dv, id);
		const n = (x: number | null, digits: number, unit: string, scale = 1) => (x === null ? null : `${formatNumber(x / scale, digits)} ${unit}`);
		add("Mass", n(v("mass"), 4, "kg"));
		if (children.length > 0 && body["parent"] === null) add("System mass", n(v("totalMass"), 4, "kg"));
		add("Year", days(v("period"), true));
		add("Distance", n(v("semiMajorAxis"), 5, "au", AU));
		add("Eccentricity", v("eccentricity") === null ? null : formatNumber(v("eccentricity")!, 4));
		add("Day", days(v("solarDay")));
		const p = typeof parent === "string" ? s.bodies.get(parent) : undefined;
		if (p && p.derived.light !== null && dv.light === p.derived.light && p.record.uuid !== dv.light) add("Month", days(v("synodicPeriod")));
		add("Surface gravity", n(v("surfaceGravity"), 3, "m/s²"));
		add("Spectral type", dv.spectralType);
		add("Life stage", dv.lifeStage ? LIFE_STAGE_LABELS[dv.lifeStage] : null);
		if (cls === "star" || cls === "remnant" || body["subtype"] === "brownDwarf") {
			add("Temperature", n(v("temperature"), 4, "K"));
			add("Luminosity", n(v("luminosity"), 4, "L☉", SOLAR_LUMINOSITY));
		}
		add("Composition", dv.compositionLabel ? COMPOSITION_LABELS[dv.compositionLabel] : null);
		if (cls === "terrestrial") {
			const Ts = v("surfaceTemperature");
			add("Surface temperature", Ts === null ? null : `${formatNumber(Ts - 273.15, 3)} °C`);
			add("Surface pressure", n(v("pressure"), 4, "atm", 101_325));
		}
		const moons = children.filter((c) => s.bodies.get(c)!.record.class !== "belt").length;
		if (moons > 0 && cls !== "star" && cls !== "remnant") add("Moons", String(moons));
		if (dv.traits.length > 0) physical.push({ label: "Traits", items: dv.traits.map((t) => text(TRAIT_LABELS[t])) });
	}
	return compact([section("Body", rows), section("Physical", physical)]);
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

/** A point on the counter, until the wiki has a display calendar. */
export function formatPoint(p: Point | undefined): string {
	if (!p) return "unknown";
	switch (p.state) {
		case "exact":
			return formatCounter(p.t);
		case "indeterminate":
			return p.dir === "past" ? "long ago" : "far future";
		case "bounded":
			return `between ${formatPoint(p.start)} and ${formatPoint(p.end)}`;
		default:
			return "unknown";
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
