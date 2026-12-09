// Small vector helpers for the frames: docs/design/astronomy.md#frames. Plain arrays, SI units.
import type { Vec3 } from "./kepler.js";

/** Three axes as unit vectors in the system's frame: x, y and z of another frame. */
export type Axes = [Vec3, Vec3, Vec3];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);

/** The unit vector along a, or a itself when it has no length. */
export function unit(a: Vec3): Vec3 {
	const n = norm(a);
	return n > 0 ? scale(a, 1 / n) : a;
}

/** a·cos θ + b·sin θ: a direction at angle θ from a towards b. */
export function turn(a: Vec3, b: Vec3, theta: number): Vec3 {
	const c = Math.cos(theta), s = Math.sin(theta);
	return [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
}

/** The angle between two directions, radians; accurate near 0 and π. */
export function angleBetween(a: Vec3, b: Vec3): number {
	return Math.atan2(norm(cross(a, b)), dot(a, b));
}

/** A vector given in some axes, back in the system's frame. */
export function fromAxes(axes: Axes, v: Vec3): Vec3 {
	const [x, y, z] = axes;
	return [x[0] * v[0] + y[0] * v[1] + z[0] * v[2], x[1] * v[0] + y[1] * v[1] + z[1] * v[2], x[2] * v[0] + y[2] * v[1] + z[2] * v[2]];
}

/** A vector of the system's frame in some axes. */
export function toAxes(axes: Axes, v: Vec3): Vec3 {
	return [dot(axes[0], v), dot(axes[1], v), dot(axes[2], v)];
}
