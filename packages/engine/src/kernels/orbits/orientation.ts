// Which way a body's axis points and how far it has turned: docs/astronomy/frames.md#orientation.
//
// Pure; used by solve to give each body its equatorial axes once.
import { orbitBasis, type Elements, type Vec3 } from "./kepler.js";
import { cross, turn, unit, type Axes } from "./vec.js";

const RAD = Math.PI / 180;
const SYSTEM_AXES: Axes = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
];

/**
 * A body's equatorial axes in the system's frame: x towards the equinox (the direction its light
 * is seen in at the northern spring equinox), z along the north pole, y completing them.
 *
 * The pole leans `tilt` from the orbit's normal, away from the body's position at true anomaly
 * `tiltDirection`, so that there the north pole leans most toward what the body orbits. The axes
 * are in the frame the orbit elements are measured in; a body without placed orbit elements uses
 * that frame's axes for its orbit plane.
 */
export function equatorialAxes(el: Elements | null, tiltDeg: number, tiltDirectionDeg: number): Axes {
	const [p, q, n] = el ? orbitBasis(el) : SYSTEM_AXES;
	const nu = tiltDirectionDeg * RAD;
	const t = tiltDeg * RAD;
	// In-plane directions at the solstice and 90° later.
	const atSolstice = turn(p, q, nu);
	const after = turn(p, q, nu + Math.PI / 2);
	const pole = unit(turn(n, [-atSolstice[0], -atSolstice[1], -atSolstice[2]], t));
	// At the spring equinox the body is 90° before the solstice, so its light is 90° after it.
	const x = unit(after);
	const y = unit(cross(pole, x));
	return [x, y, pole];
}

/**
 * The prime meridian's angle east of the equinox, radians, `seconds` after the spin epoch, for a
 * body turning once in `siderealPeriod` seconds. Bodies turn counterclockwise about their north
 * pole, the direction of their spin; a tilt above 90° makes that retrograde against the orbit.
 */
export function rotationAngle(primeMeridianDeg: number, siderealPeriod: number, seconds: number): number {
	const turned = (2 * Math.PI * seconds) / siderealPeriod;
	const w = primeMeridianDeg * RAD + turned;
	const tau = 2 * Math.PI;
	return ((w % tau) + tau) % tau;
}

/** The body-fixed axes: equatorial axes turned by the rotation angle about the pole. */
export function fixedAxes(eq: Axes, w: number): Axes {
	const [x, y, z] = eq;
	return [turn(x, y, w), turn(y, [-x[0], -x[1], -x[2]], w), z];
}

export type { Vec3 };
