// Frames, orientation and sky positions: docs/design/astronomy.md#frames.
import { describe, expect, it } from "vitest";
import type { BodyRecord } from "../src/kernels/orbits/index.js";
import { directionIn, horizontal, placeFrame, pointIn, pointOut, positionOf, skyOf, solve, spherical } from "../src/kernels/orbits/index.js";
import { valueOf } from "../src/kernels/orbits/index.js";
import { uuid } from "./helpers.js";

/** The kernel takes instants in seconds; these tests count days. */
const D = 86_400;
const DEG = 180 / Math.PI;
const SUN = uuid(2), EARTH = uuid(3), MOON = uuid(4);

const sun: BodyRecord = { uuid: SUN, name: "Sun", class: "star", parent: null, bulk: { mass: { m: 1, e: 0, unit: "solarMass" }, radius: { m: 1, e: 0, unit: "solarRadius" }, luminosity: { m: 1, e: 0, unit: "solarLuminosity" } } };
// A circular year with the spring equinox at t = 0 and the northern solstice a quarter year on.
const earth: BodyRecord = {
	uuid: EARTH,
	name: "Earth",
	class: "terrestrial",
	parent: SUN,
	bulk: { mass: { m: 1, e: 0, unit: "earthMass" }, radius: { m: 6371, e: 0, unit: "km" } },
	orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, inclination: { m: 7, e: 0 }, ascendingNode: { m: 30, e: 0 } },
	spin: { solarDay: { m: 24, e: 0, unit: "h" }, axialTilt: { m: 2344, e: -2 }, tiltDirection: { m: 90, e: 0 } },
};
const moon: BodyRecord = { uuid: MOON, name: "Moon", class: "terrestrial", parent: EARTH, bulk: { mass: { m: 7342, e: 19, unit: "kg" }, radius: { m: 17374, e: -1, unit: "km" } }, orbit: { period: { m: 27321661, e: -6, unit: "earthDay" } } };

const s = solve([sun, earth, moon]);
const year = valueOf(s.bodies.get(EARTH)!.derived, "period")! / 86_400;
const sunFrom = (day: number) => skyOf(s, { kind: "equatorial", body: EARTH }, SUN, day * D)!;
const decOf = (day: number) => spherical(sunFrom(day).direction).lat * DEG;

describe("orientation", () => {
	it("puts the Sun at the equinox and the solstices", () => {
		expect(Math.abs(decOf(0))).toBeLessThan(1e-6);
		expect(spherical(sunFrom(0).direction).lon * DEG).toBeCloseTo(0, 5);
		expect(decOf(year / 4)).toBeCloseTo(23.44, 5);
		expect(spherical(sunFrom(year / 4).direction).lon * DEG).toBeCloseTo(90, 5);
		expect(Math.abs(decOf(year / 2))).toBeLessThan(1e-6);
		expect(decOf((3 * year) / 4)).toBeCloseTo(-23.44, 5);
	});

	it("keeps the pole fixed in space", () => {
		const a = placeFrame(s, { kind: "equatorial", body: EARTH }, 0)!;
		const b = placeFrame(s, { kind: "equatorial", body: EARTH }, 200 * D)!;
		expect(b.axes).toEqual(a.axes);
	});

	it("turns the body-fixed frame once a sidereal day", () => {
		const sidereal = valueOf(s.bodies.get(EARTH)!.derived, "rotationPeriod")! / 86_400;
		const a = placeFrame(s, { kind: "fixed", body: EARTH }, 3 * D)!;
		const b = placeFrame(s, { kind: "fixed", body: EARTH }, (3 + sidereal) * D)!;
		for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(b.axes[i]![j]).toBeCloseTo(a.axes[i]![j]!, 9);
	});
});

describe("sky", () => {
	const highest = (lat: number, day: number) => {
		let most = -90;
		for (let i = 0; i <= 2000; i++) {
			const d = day - 0.5 + i / 2000;
			most = Math.max(most, horizontal(skyOf(s, { kind: "topocentric", body: EARTH, lat, lon: 0 }, SUN, d * D)!.direction).altitude * DEG);
		}
		return most;
	};

	it("gives the Sun's noon altitude by latitude and season", () => {
		expect(highest(0, 0)).toBeGreaterThan(89.5);
		expect(highest(40, 0)).toBeCloseTo(50, 0);
		expect(highest(40, year / 4)).toBeCloseTo(73.44, 0);
		expect(highest(-40, year / 4)).toBeCloseTo(26.56, 0);
	});

	it("gives the Moon's phase and elongation", () => {
		const month = valueOf(s.bodies.get(MOON)!.derived, "synodicPeriod")! / 86_400;
		let fullest = 0, newest = 1;
		for (let i = 0; i < 200; i++) {
			const p = skyOf(s, { kind: "equatorial", body: EARTH }, MOON, ((month * i) / 200) * D)!;
			fullest = Math.max(fullest, p.illuminated!);
			newest = Math.min(newest, p.illuminated!);
			expect(Math.abs(p.illuminated! - (1 - Math.cos(p.elongation!)) / 2)).toBeLessThan(0.01);
		}
		// The Moon orbits in Earth's equator, 23.44° off the ecliptic, so it is never quite full or new.
		expect(fullest).toBeGreaterThan(0.99);
		expect(newest).toBeLessThan(0.01);
		const r = skyOf(s, { kind: "equatorial", body: EARTH }, MOON, 0)!.angularRadius * DEG;
		expect(r).toBeGreaterThan(0.25);
		expect(r).toBeLessThan(0.27);
	});

	it("moves points in and out of a frame, directions without the origin", () => {
		const f = placeFrame(s, { kind: "topocentric", body: EARTH, lat: 35, lon: 120 }, 42.3 * D)!;
		const p = positionOf(s, MOON, 42.3 * D)!;
		const back = pointOut(f, pointIn(f, p));
		for (let i = 0; i < 3; i++) expect(back[i]).toBeCloseTo(p[i]!, -1);
		const d = directionIn(f, [0, 0, 1]);
		expect(Math.hypot(...d)).toBeCloseTo(1, 12);
		expect(directionIn({ ...f, origin: [1e12, 0, 0] }, [0, 0, 1])).toEqual(d);
	});
});
