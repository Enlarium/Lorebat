// Bodies as seen from somewhere: docs/design/astronomy.md#sky-and-eclipses.
//
// Light-time and aberration are ignored, bodies are spheres, and each body is lit by one light:
// the nearest luminous body it orbits, or the brightest at its system's centre.
import type { Vec3 } from "./kepler.js";
import { placeFrame, pointIn, type Frame } from "./frames.js";
import { positionOf, type Solution } from "./system.js";
import { angleBetween, norm, sub } from "./vec.js";

type Uuid = string;

/** The angular radius of a sphere of radius r at distance d, radians; 0 without a radius, π/2 from inside it. */
export function angularRadius(r: number | null, d: number): number {
	if (r === null || !(r > 0)) return 0;
	return r >= d ? Math.PI / 2 : Math.asin(r / d);
}

/**
 * The body whose light falls on a body: the nearest luminous body it orbits, or at a system the
 * brightest of the bodies at its centre other than itself. Null in the dark, and for a star at its
 * system's centre with no other there.
 */
export function lightOf(s: Solution, id: Uuid): Uuid | null {
	let link = s.bodies.get(id);
	let at = link?.record.parent == null ? undefined : s.bodies.get(link.record.parent);
	while (link && at) {
		if (at.record.kind === "system") {
			let best: Uuid | null = null;
			let most = 0;
			for (const c of at.children) {
				const child = s.bodies.get(c)!;
				const L = child.derived.luminosity ?? 0;
				if (!child.record.orbit && c !== link.record.uuid && c !== id && L > most) {
					best = c;
					most = L;
				}
			}
			if (best !== null) return best;
		} else if ((at.derived.luminosity ?? 0) > 0) return at.record.uuid;
		link = at;
		at = at.record.parent === null ? undefined : s.bodies.get(at.record.parent);
	}
	return null;
}

export interface SkyPosition {
	/** Towards the body, in the observer's frame, unit. */
	direction: Vec3;
	/** From the observer, m. */
	distance: number;
	/** Radians. */
	angularRadius: number;
	/** Sun–body–observer angle, radians, and the share of the disc that is lit; null for a light or a body in the dark. */
	phaseAngle: number | null;
	illuminated: number | null;
	/** Angle from the observer's own light, radians; null without one. */
	elongation: number | null;
}

/**
 * Where a body is seen from a frame's origin on a day: the observer's body's centre for an orbital,
 * equatorial or fixed frame, a place on its surface for a topocentric one. Null when either can't
 * be placed.
 */
export function skyOf(s: Solution, observer: Frame, target: Uuid, day: number): SkyPosition | null {
	const f = placeFrame(s, observer, day);
	const t = s.bodies.get(target);
	const at = positionOf(s, target, day);
	if (!f || !t || !at) return null;
	const rel = sub(at, f.origin);
	const distance = norm(rel);
	if (!(distance > 0)) return null;
	const local = pointIn(f, at);
	const direction: Vec3 = [local[0] / distance, local[1] / distance, local[2] / distance];

	let phaseAngle: number | null = null;
	let illuminated: number | null = null;
	const light = (t.derived.luminosity ?? 0) > 0 ? null : lightOf(s, target);
	const lightAt = light === null ? null : positionOf(s, light, day);
	if (lightAt) {
		phaseAngle = angleBetween(sub(lightAt, at), sub(f.origin, at));
		illuminated = (1 + Math.cos(phaseAngle)) / 2;
	}

	let elongation: number | null = null;
	if (observer.kind !== "system") {
		const own = lightOf(s, observer.body);
		const ownAt = own === null || own === target ? null : positionOf(s, own, day);
		if (ownAt) elongation = angleBetween(sub(ownAt, f.origin), rel);
	}
	return { direction, distance, angularRadius: angularRadius(t.derived.radius, distance), phaseAngle, illuminated, elongation };
}
