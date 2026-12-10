// Bodies as seen from somewhere: docs/design/astronomy.md#sky-and-eclipses.
//
// Light-time and aberration are ignored, bodies are spheres, and each body is lit by one light:
// the nearest luminous body it orbits.
import type { Vec3 } from "./kepler.js";
import { placeFrame, pointIn, type Frame } from "./frames.js";
import { positionOf, valueOf, type Solution } from "./system.js";
import { angleBetween, norm, sub } from "./vec.js";

type Uuid = string;

/** The angular radius of a sphere of radius r at distance d, radians; 0 without a radius, π/2 from inside it. */
export function angularRadius(r: number | null, d: number): number {
	if (r === null || !(r > 0)) return 0;
	return r >= d ? Math.PI / 2 : Math.asin(r / d);
}

/** The body whose light falls on a body: its nearest luminous ancestor, or null in the dark. */
export function lightOf(s: Solution, id: Uuid): Uuid | null {
	return s.bodies.get(id)?.derived.light ?? null;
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
 * Where a body is seen from a frame's origin at an instant: the observer's body's centre for an orbital,
 * equatorial or fixed frame, a place on its surface for a topocentric one. Null when either can't
 * be placed.
 */
export function skyOf(s: Solution, observer: Frame, target: Uuid, t: number): SkyPosition | null {
	const f = placeFrame(s, observer, t);
	const body = s.bodies.get(target);
	const at = positionOf(s, target, t);
	if (!f || !body || !at) return null;
	const rel = sub(at, f.origin);
	const distance = norm(rel);
	if (!(distance > 0)) return null;
	const local = pointIn(f, at);
	const direction: Vec3 = [local[0] / distance, local[1] / distance, local[2] / distance];

	let phaseAngle: number | null = null;
	let illuminated: number | null = null;
	const light = (valueOf(body.derived, "luminosity") ?? 0) > 0 ? null : lightOf(s, target);
	const lightAt = light === null ? null : positionOf(s, light, t);
	if (lightAt) {
		phaseAngle = angleBetween(sub(lightAt, at), sub(f.origin, at));
		illuminated = (1 + Math.cos(phaseAngle)) / 2;
	}

	let elongation: number | null = null;
	if (observer.kind !== "system") {
		const own = lightOf(s, observer.body);
		const ownAt = own === null || own === target ? null : positionOf(s, own, t);
		if (ownAt) elongation = angleBetween(sub(ownAt, f.origin), rel);
	}
	return { direction, distance, angularRadius: angularRadius(valueOf(body.derived, "radius"), distance), phaseAngle, illuminated, elongation };
}
