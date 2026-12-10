// Eclipses, transits and occultations: docs/design/astronomy.md#sky-and-eclipses.
//
// One primitive: a near body's disc over a far one's, seen from a point. A solar eclipse is a moon
// over the light seen from a planet; a lunar eclipse is the planet over the light seen from the
// moon, which is the moon in the planet's shadow; a transit is an inner planet over the light.
//
// Seen from a body's centre, the threshold is widened by the body's own angular radius as seen from
// the near body (parallax), so an eclipse is found when it happens anywhere on the body. Its type
// and coverage are those at the best place, approximated by taking that parallax off the separation.
import type { Vec3 } from "./kepler.js";
import { synodic } from "./derived.js";
import { angularRadius, lightOf } from "./sky.js";
import { positionOf, valueOf, type Solution } from "./system.js";
import { angleBetween, norm, sub } from "./vec.js";

type Uuid = string;

export type OverlapType = "none" | "partial" | "annular" | "total";

/**
 * How much of a far disc of angular radius `rFar` a near disc of radius `rNear` covers, its centre
 * `sep` away (radians, small angles): the type and the covered share of the far disc's area.
 */
export function discOverlap(sep: number, rFar: number, rNear: number): { type: OverlapType; coverage: number } {
	if (!(rFar > 0) || !(rNear > 0) || sep >= rFar + rNear) return { type: "none", coverage: 0 };
	if (sep <= Math.abs(rFar - rNear)) {
		return rNear >= rFar ? { type: "total", coverage: 1 } : { type: "annular", coverage: (rNear * rNear) / (rFar * rFar) };
	}
	const d = sep, r = rNear, R = rFar;
	const clamp = (x: number) => Math.max(-1, Math.min(1, x));
	const lens =
		r * r * Math.acos(clamp((d * d + r * r - R * R) / (2 * d * r))) +
		R * R * Math.acos(clamp((d * d + R * R - r * r) / (2 * d * R))) -
		0.5 * Math.sqrt(Math.max(0, (-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R)));
	return { type: "partial", coverage: Math.min(1, lens / (Math.PI * R * R)) };
}

export type EclipseKind = "solar" | "lunar" | "transit";

/** A near body passing over a far one, seen from the observing body. */
export interface Pairing {
	kind: EclipseKind;
	/** The body seen from: the planet for a solar eclipse or a transit, the moon for a lunar eclipse. */
	from: Uuid;
	near: Uuid;
	far: Uuid;
}

export interface Occultation extends Pairing {
	/** Centre to centre, as seen from the observing body's centre, radians. */
	separation: number;
	type: OverlapType;
	coverage: number;
}

export interface Eclipse extends Pairing {
	/** Instants, s, fractional: first contact, greatest, last contact anywhere on the observing body. */
	start: number;
	peak: number;
	end: number;
	/** At the peak, at the best place. */
	type: Exclude<OverlapType, "none">;
	coverage: number;
}

/**
 * What can pass in front of what, seen from a body or its moons: its moons over its light (solar),
 * itself over its light seen from each moon (lunar), and planets nearer the same light (transits).
 */
export function pairings(s: Solution, observer: Uuid): Pairing[] {
	const o = s.bodies.get(observer);
	if (!o) return [];
	const out: Pairing[] = [];
	const light = lightOf(s, observer);
	if (light !== null) {
		for (const c of o.children) {
			const m = s.bodies.get(c)!;
			if (!m.elements || (valueOf(m.derived, "luminosity") ?? 0) > 0) continue;
			out.push({ kind: "solar", from: observer, near: c, far: light });
			if (lightOf(s, c) === light) out.push({ kind: "lunar", from: c, near: observer, far: light });
		}
		const parent = o.record.parent === null ? undefined : s.bodies.get(o.record.parent);
		const a = valueOf(o.derived, "semiMajorAxis");
		if (parent && a !== null) {
			for (const c of parent.children) {
				const sib = s.bodies.get(c)!;
				const sa = valueOf(sib.derived, "semiMajorAxis");
				if (c === observer || !sib.elements || sa === null || sa >= a || (valueOf(sib.derived, "luminosity") ?? 0) > 0) continue;
				if (lightOf(s, c) === light) out.push({ kind: "transit", from: observer, near: c, far: light });
			}
		}
	}
	return out;
}

interface Geometry {
	sep: number;
	rNear: number;
	rFar: number;
	parallax: number;
	/** The near body's angular radius from the nearest place on the observing body. */
	rNearBest: number;
}

function geometry(s: Solution, p: Pairing, t: number, from?: Vec3): Geometry | null {
	const o = from ?? positionOf(s, p.from, t);
	const n = positionOf(s, p.near, t);
	const f = positionOf(s, p.far, t);
	if (!o || !n || !f) return null;
	const toNear = sub(n, o), toFar = sub(f, o);
	const dn = norm(toNear), df = norm(toFar);
	if (!(dn > 0) || !(df > 0) || dn >= df) return { sep: Math.PI, rNear: 0, rFar: 0, parallax: 0, rNearBest: 0 };
	const R = (id: Uuid) => valueOf(s.bodies.get(id)!.derived, "radius");
	const rFrom = from ? 0 : (R(p.from) ?? 0);
	const rNear = angularRadius(R(p.near), dn);
	return {
		sep: angleBetween(toNear, toFar),
		rNear,
		rFar: angularRadius(R(p.far), df),
		parallax: angularRadius(rFrom, dn),
		rNearBest: rFrom > 0 && dn > rFrom ? angularRadius(R(p.near), dn - rFrom) : rNear,
	};
}

const margin = (g: Geometry) => g.sep - (g.rFar + g.rNear + g.parallax);
const best = (g: Geometry) => discOverlap(Math.max(0, g.sep - g.parallax), g.rFar, g.rNearBest);

/**
 * The eclipses and transits in progress at an instant, seen from a body and its moons; or, given a
 * point (a place on the body's surface, in the system's frame), those seen from exactly there.
 */
export function occultationsAt(s: Solution, observer: Uuid, t: number, from?: Vec3): Occultation[] {
	const out: Occultation[] = [];
	for (const p of pairings(s, observer)) {
		const g = geometry(s, p, t, p.from === observer ? from : undefined);
		if (!g || margin(g) >= 0) continue;
		const o = best(g);
		if (o.type !== "none") out.push({ ...p, separation: g.sep, ...o });
	}
	return out;
}

export interface EclipseSearch {
	eclipses: Eclipse[];
	/** The search stopped early, at `until`, after too many samples or results. */
	truncated: boolean;
	until: number;
}

/** Samples of each pairing's separation per synodic period: enough to bracket each closest approach. */
const SAMPLES_PER_PERIOD = 64;
const MAX_SAMPLES = 400_000;
const MAX_RESULTS = 500;
const GOLDEN = (Math.sqrt(5) - 1) / 2;

/**
 * Every eclipse and transit seen from a body or its moons between two instants, by peak. Each pairing's
 * separation is sampled a few dozen times per synodic period; every closest approach is refined to
 * its least margin, and when that is below contact, the contacts are found by bisection.
 */
export function findEclipses(s: Solution, observer: Uuid, from: number, to: number): EclipseSearch {
	const found: Eclipse[] = [];
	let budget = MAX_SAMPLES;
	let until = to;
	let truncated = false;
	for (const p of pairings(s, observer)) {
		const near = s.bodies.get(p.near)!, from_ = s.bodies.get(p.from)!;
		const period = p.kind === "transit" ? synodic(valueOf(near.derived, "period"), valueOf(from_.derived, "period")) : p.kind === "solar" ? valueOf(near.derived, "synodicPeriod") : valueOf(from_.derived, "synodicPeriod");
		if (period === null || !(period > 0)) continue;
		const step = period / SAMPLES_PER_PERIOD;
		const m = (t: number): number => {
			const g = geometry(s, p, t);
			return g ? margin(g) : Infinity;
		};
		let samples = Math.ceil((to - from) / step) + 2;
		if (samples > budget) {
			samples = budget;
			truncated = true;
			until = Math.min(until, from + (samples - 2) * step);
		}
		budget -= samples;
		let prev = m(from - step), cur = m(from);
		for (let i = 1; i < samples; i++) {
			const t = from + i * step;
			const next = m(t);
			// A closest approach, which may dip below contact: refine it within its bracket.
			if (cur <= prev && cur < next) refine(p, t - 2 * step, t, m, step);
			prev = cur;
			cur = next;
		}
	}

	function refine(p: Pairing, a: number, b: number, m: (d: number) => number, step: number): void {
		// Golden-section search for the least margin.
		let x1 = b - GOLDEN * (b - a), x2 = a + GOLDEN * (b - a);
		let f1 = m(x1), f2 = m(x2);
		for (let k = 0; k < 80 && b - a > 1e-2; k++) {
			if (f1 < f2) {
				b = x2; x2 = x1; f2 = f1; x1 = b - GOLDEN * (b - a); f1 = m(x1);
			} else {
				a = x1; x1 = x2; f1 = f2; x2 = a + GOLDEN * (b - a); f2 = m(x2);
			}
		}
		const peak = (a + b) / 2;
		if (m(peak) >= 0 || peak < from || peak > until) return;
		const edge = (inside: number, dir: 1 | -1): number => {
			let out = inside + dir * step;
			for (let k = 0; k < 1000 && m(out) < 0; k++) out += dir * step;
			let lo = inside, hi = out;
			for (let k = 0; k < 60 && Math.abs(hi - lo) > 1e-2; k++) {
				const mid = (lo + hi) / 2;
				if (m(mid) < 0) lo = mid;
				else hi = mid;
			}
			return (lo + hi) / 2;
		};
		const g = geometry(s, p, peak)!;
		const o = best(g);
		if (o.type === "none") return;
		found.push({ ...p, start: edge(peak, -1), peak, end: edge(peak, 1), type: o.type, coverage: o.coverage });
	}

	const kept = found.filter((e) => e.peak <= until).sort((x, y) => x.peak - y.peak);
	if (kept.length > MAX_RESULTS) {
		truncated = true;
		until = kept[MAX_RESULTS - 1]!.peak;
		kept.length = MAX_RESULTS;
	}
	return { eclipses: kept, truncated, until };
}
