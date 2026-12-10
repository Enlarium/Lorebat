// Reference frames: docs/design/astronomy.md#frames.
//
// Every position the kernel computes is in a system's frame: the system at the origin, z along
// the normal of its reference plane. A frame here is an origin and three axes in that frame, so a
// point or a direction can be seen from a body, its surface or its orbit. Directions at infinity
// (the light of other stars, one day a star map) take only the rotation.
import { orbitBasis, type Vec3 } from "./kepler.js";
import { fixedAxes, rotationAngle } from "./orientation.js";
import { positionOf, secondsSince, valueOf, type Solution, type SolvedBody } from "./system.js";
import { decimalValue } from "./units.js";
import { add, fromAxes, scale, sub, toAxes, type Axes } from "./vec.js";

type Uuid = string;
const RAD = Math.PI / 180;

export type Frame =
	/** Inertial; the central body at the origin, z along its north pole: the system's reference plane. */
	| { kind: "system" }
	/** Inertial, centred on a body: x towards its periapsis, z along its orbit's normal. */
	| { kind: "orbital"; body: Uuid }
	/** Inertial, centred on a body: x towards its equinox, z along its north pole (right ascension, declination). */
	| { kind: "equatorial"; body: Uuid }
	/** Turning with a body: x towards its prime meridian, z along its north pole (longitude, latitude). */
	| { kind: "fixed"; body: Uuid }
	/** A place on a body's surface, latitude and longitude in degrees: x east, y north, z up (azimuth, altitude). */
	| { kind: "topocentric"; body: Uuid; lat: number; lon: number };

/** A frame placed at an instant: its origin and axes in the system's frame. */
export interface Placed {
	origin: Vec3;
	axes: Axes;
}

const IDENTITY: Axes = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
];

/** The prime meridian's angle east of the equinox at an instant, radians, or null when the body's rotation isn't known. */
export function rotationAt(s: Solution, b: SolvedBody, t: number): number | null {
	const period = valueOf(b.derived, "rotationPeriod");
	if (period === null || !(period > 0)) return null;
	const w0 = b.record.spin?.primeMeridian ? decimalValue(b.record.spin.primeMeridian) : 0;
	return rotationAngle(w0, period, secondsSince(b.epoch, t));
}

/**
 * A frame at an instant, or null when its body can't be placed (no orbit elements, outside a system)
 * or, for the body-fixed and surface frames, its rotation isn't known. A body that doesn't rotate
 * has no fixed frame; that is a rotation period to give, not a locked default.
 */
export function placeFrame(s: Solution, f: Frame, t: number): Placed | null {
	if (f.kind === "system") return { origin: [0, 0, 0], axes: IDENTITY };
	const b = s.bodies.get(f.body);
	if (!b) return null;
	const origin = positionOf(s, f.body, t);
	if (!origin) return null;
	switch (f.kind) {
		case "orbital":
			return { origin, axes: b.elements ? (orbitBasis(b.elements).map((v) => fromAxes(b.frame, v)) as Axes) : b.frame };
		case "equatorial":
			return { origin, axes: b.equator };
		case "fixed":
		case "topocentric": {
			const w = rotationAt(s, b, t);
			if (w === null) return null;
			const fixed = fixedAxes(b.equator, w);
			if (f.kind === "fixed") return { origin, axes: fixed };
			return topocentric(origin, fixed, valueOf(b.derived, "radius") ?? 0, f.lat, f.lon);
		}
	}
}

/** The place at a latitude and longitude, degrees, on a sphere of radius r: east, north, up. */
function topocentric(centre: Vec3, fixed: Axes, r: number, latDeg: number, lonDeg: number): Placed {
	const lat = latDeg * RAD, lon = lonDeg * RAD;
	const cl = Math.cos(lat), sl = Math.sin(lat), co = Math.cos(lon), so = Math.sin(lon);
	const up = fromAxes(fixed, [cl * co, cl * so, sl]);
	const east = fromAxes(fixed, [-so, co, 0]);
	const north = fromAxes(fixed, [-sl * co, -sl * so, cl]);
	return { origin: add(centre, scale(up, r)), axes: [east, north, up] };
}

/** A point of the system's frame, seen in a placed frame. */
export function pointIn(f: Placed, p: Vec3): Vec3 {
	return toAxes(f.axes, sub(p, f.origin));
}

/** A point of a placed frame, back in the system's frame. */
export function pointOut(f: Placed, p: Vec3): Vec3 {
	return add(f.origin, fromAxes(f.axes, p));
}

/** A direction of the system's frame (towards something at infinity), seen in a placed frame. */
export function directionIn(f: Placed, d: Vec3): Vec3 {
	return toAxes(f.axes, d);
}

/**
 * A vector as longitude east of x in the xy plane and latitude towards z, radians, and its length:
 * right ascension and declination in an equatorial frame, longitude and latitude in a fixed one.
 */
export function spherical(v: Vec3): { lon: number; lat: number; r: number } {
	const r = Math.hypot(v[0], v[1], v[2]);
	const tau = 2 * Math.PI;
	const lon = ((Math.atan2(v[1], v[0]) % tau) + tau) % tau;
	return { lon, lat: r > 0 ? Math.asin(Math.max(-1, Math.min(1, v[2] / r))) : 0, r };
}

/** A vector of a topocentric frame as azimuth (from north through east) and altitude, radians. */
export function horizontal(v: Vec3): { azimuth: number; altitude: number; r: number } {
	const r = Math.hypot(v[0], v[1], v[2]);
	const tau = 2 * Math.PI;
	const azimuth = ((Math.atan2(v[0], v[1]) % tau) + tau) % tau;
	return { azimuth, altitude: r > 0 ? Math.asin(Math.max(-1, Math.min(1, v[2] / r))) : 0, r };
}
