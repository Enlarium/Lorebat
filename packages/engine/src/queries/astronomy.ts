// Astronomy queries: docs/design/astronomy.md. Everything here is derived, for display only.
import type { AstronomyDistance, AstronomyEclipses, AstronomyInfo, AstronomyPositions, AstronomySky, BodyInfo, SkyBody, Uuid } from "@lorebat/protocol";
import { distance, findEclipses, fromAxes, horizontal, toAxes, occultationsAt, orbitAround, placeFrame, positionOf, positions, rotationAt, skyOf, spherical, synodic, type Frame } from "../kernels/orbits/index.js";
import { astronomy, bodyDraftOf } from "../model/bodies.js";
import { timelineOf } from "../model/calendars.js";
import type { Store } from "../model/store.js";
import { ArgsError } from "../commands.js";

export function astronomyInfo(store: Store): AstronomyInfo {
	const s = astronomy(store);
	const t = timelineOf(store);
	const home = (t?.["home"] as Uuid | undefined) ?? null;
	const bodies: BodyInfo[] = s.order.map((id) => {
		const b = s.bodies.get(id)!;
		const e = store.get(id)!;
		return {
			uuid: id,
			given: bodyDraftOf(e),
			article: (e["article"] as Uuid | undefined) ?? null,
			system: b.system,
			children: [...b.children],
			depth: b.depth,
			derived: b.derived,
			warnings: [...b.warnings],
		};
	});
	return { systems: [...s.systems], bodies, home, dayLengthMs: s.dayLengthMs };
}

function dayArg(v: unknown, name: string): number {
	if (typeof v !== "number" || !Number.isFinite(v)) throw new ArgsError(`${name} must be a number of days`);
	return v;
}

export function astronomyPositions(store: Store, args: Record<string, unknown>): AstronomyPositions {
	const system = args["system"];
	const day = dayArg(args["day"], "day");
	const s = astronomy(store);
	if (typeof system !== "string" || !s.systems.includes(system)) throw new ArgsError("system must be a system");
	const at = positions(s, system, day);
	const out: AstronomyPositions["bodies"] = [];
	for (const [id, p] of at) {
		const b = s.bodies.get(id)!;
		const parentAt = b.record.parent === null ? undefined : at.get(b.record.parent);
		const orbit = parentAt && b.record.orbit ? orbitAround(b, parentAt) : null;
		out.push({ uuid: id, x: p[0], y: p[1], z: p[2], orbit, axes: b.equator, rotation: rotationAt(s, b, day) });
	}
	return { system, day, bodies: out };
}

export function astronomyDistance(store: Store, args: Record<string, unknown>): AstronomyDistance {
	const day = dayArg(args["day"], "day");
	const span = args["span"] === undefined ? 0 : dayArg(args["span"], "span");
	if (span < 0) throw new ArgsError("span must not be negative");
	const s = astronomy(store);
	const a = s.bodies.get(String(args["a"]));
	const b = s.bodies.get(String(args["b"]));
	if (!a || !b) throw new ArgsError("a and b must be bodies");
	const at = (d: number) => {
		const pa = positionOf(s, a.record.uuid, d);
		const pb = positionOf(s, b.record.uuid, d);
		return pa && pb ? distance(pa, pb) : null;
	};
	const now = at(day);
	let min = now;
	let max = now;
	if (now !== null && span > 0) {
		const samples = 720;
		for (let i = 1; i <= samples; i++) {
			const d = at(day + (span * i) / samples);
			if (d === null) continue;
			min = Math.min(min!, d);
			max = Math.max(max!, d);
		}
	}
	// Siblings share a parent; a body and its parent's sibling (a moon and another planet) don't.
	let synodicPeriod: number | null = null;
	if (a.record.parent !== null && a.record.parent === b.record.parent) synodicPeriod = synodic(a.derived.period, b.derived.period);
	else if (a.record.parent === b.record.uuid) synodicPeriod = a.derived.synodicPeriod;
	else if (b.record.parent === a.record.uuid) synodicPeriod = b.derived.synodicPeriod;
	return { now, min, max, synodicPeriod };
}

const DEG = 180 / Math.PI;
/** The longest span `astronomy.eclipses` searches in one call, in days. */
export const ECLIPSE_SPAN_DAYS = 200_000;

function angleArg(v: unknown, name: string, limit: number): number | undefined {
	if (v === undefined) return undefined;
	if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > limit) throw new ArgsError(`${name} must be a number of degrees within ±${limit}`);
	return v;
}

export function astronomySky(store: Store, args: Record<string, unknown>): AstronomySky {
	const day = dayArg(args["day"], "day");
	const observer = String(args["observer"]);
	const s = astronomy(store);
	const o = s.bodies.get(observer);
	if (!o || o.system === null) throw new ArgsError("observer must be a body in a system");
	const lat = angleArg(args["lat"], "lat", 90);
	const lon = angleArg(args["lon"], "lon", 360);
	if ((lat === undefined) !== (lon === undefined)) throw new ArgsError("lat and lon go together");
	const place = lat === undefined ? null : { lat, lon: lon! };
	const eq: Frame = { kind: "equatorial", body: observer };
	const topo: Frame | null = place && { kind: "topocentric", body: observer, lat: place.lat, lon: place.lon };
	const placed = topo ? placeFrame(s, topo, day) : placeFrame(s, eq, day);

	let bodies: SkyBody[] | null = null;
	const eqAxes = o.equator;
	if (placed) {
		bodies = [];
		for (const id of s.order) {
			const b = s.bodies.get(id)!;
			if (id === observer || b.system !== o.system || b.record.kind === "system") continue;
			// Right ascension and declination from where the observer stands, altitude from the place.
			const at = skyOf(s, topo ?? eq, id, day);
			if (!at) continue;
			const fromPlace = topo ? horizontal(at.direction) : null;
			const radec = spherical(topo ? toAxes(eqAxes, fromAxes(placed.axes, at.direction)) : at.direction);
			bodies.push({
				uuid: id,
				ra: radec.lon * DEG,
				dec: radec.lat * DEG,
				azimuth: fromPlace ? fromPlace.azimuth * DEG : null,
				altitude: fromPlace ? fromPlace.altitude * DEG : null,
				distance: at.distance,
				angularRadius: at.angularRadius * DEG,
				phaseAngle: at.phaseAngle === null ? null : at.phaseAngle * DEG,
				illuminated: at.illuminated,
				elongation: at.elongation === null ? null : at.elongation * DEG,
			});
		}
	}
	const occultations = occultationsAt(s, observer, day, topo && placed ? placed.origin : undefined).map((x) => ({
		kind: x.kind,
		from: x.from,
		near: x.near,
		far: x.far,
		type: x.type as Exclude<typeof x.type, "none">,
		coverage: x.coverage,
	}));
	return { observer, day, place, bodies, occultations };

}

export function astronomyEclipses(store: Store, args: Record<string, unknown>): AstronomyEclipses {
	const from = dayArg(args["from"], "from");
	const to = dayArg(args["to"], "to");
	if (to < from) throw new ArgsError("to must not be before from");
	if (to - from > ECLIPSE_SPAN_DAYS) throw new ArgsError(`an eclipse search spans at most ${ECLIPSE_SPAN_DAYS} days`);
	const s = astronomy(store);
	const observer = String(args["observer"]);
	const o = s.bodies.get(observer);
	if (!o || o.system === null) throw new ArgsError("observer must be a body in a system");
	const r = findEclipses(s, observer, from, to);
	return {
		eclipses: r.eclipses.map((e) => ({ kind: e.kind, from: e.from, near: e.near, far: e.far, start: e.start, peak: e.peak, end: e.end, type: e.type, coverage: e.coverage })),
		truncated: r.truncated,
		until: r.until,
	};
}
