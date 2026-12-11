// The orbits solver against the real Solar System: docs/astronomy/solving.md.
// The models' own anchors are in astronomy-spec.test.ts.
import { describe, expect, it } from "vitest";
import type { BodyRecord } from "../src/kernels/orbits/index.js";
import {
	AU,
	distance,
	eccentricAnomaly,
	effectiveInputs,
	formatDecimal,
	meanConjunction,
	meanLongitudeZero,
	ORBIT_GROUP,
	orbitAround,
	parseDecimal,
	positionOf,
	positions,
	solve,
	toDecimal,
	toSI,
	valueOf,
	type Solution,
	type ValueId,
} from "../src/kernels/orbits/index.js";
import { uuid } from "./helpers.js";

const DAY = 86_400;
const SUN = uuid(2), EARTH = uuid(3), MOON = uuid(4), MARS = uuid(5), PROBE = uuid(6), BELT = uuid(7);
const q = <U extends string>(m: number, e: number, unit: U) => ({ m, e, unit });

const sun: BodyRecord = { uuid: SUN, name: "Sun", class: "star", parent: null, age: q(46, -1, "gigayear"), bulk: { mass: q(1, 0, "solarMass"), pinned: ["mass"] }, spin: { period: q(2538, -2, "earthDay") } };
const earth: BodyRecord = {
	uuid: EARTH,
	name: "Earth",
	class: "terrestrial",
	parent: SUN,
	bulk: { mass: q(1, 0, "earthMass"), radius: q(6371, 0, "km"), pinned: ["mass", "radius"] },
	orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 167, e: -4 }, pinned: ["semiMajorAxis", "eccentricity"] },
	spin: { period: q(86164, 0, "s"), axialTilt: { m: 2344, e: -2 } },
	albedo: { m: 3, e: -1 },
	climate: { opticalDepth: { m: 83, e: -2 } },
	atmosphere: { pressure: q(1, 0, "atm"), gases: [{ gas: "N2", fraction: { m: 78, e: -2 } }, { gas: "O2", fraction: { m: 21, e: -2 } }, { gas: "Ar", fraction: { m: 1, e: -2 } }] },
};
const moon: BodyRecord = {
	uuid: MOON,
	name: "Moon",
	class: "terrestrial",
	parent: EARTH,
	bulk: { mass: q(7342, 19, "kg"), radius: q(17374, -1, "km") },
	orbit: { period: q(27321661, -6, "earthDay"), eccentricity: { m: 549, e: -4 } },
	spin: { mode: "locked" },
};

const near = (x: number | null | undefined, want: number, rel = 1e-3) => {
	expect(x).not.toBeNull();
	expect(x).toBeDefined();
	expect(Math.abs(x! - want) / Math.abs(want)).toBeLessThan(rel);
};
const v = (s: Solution, id: string, key: ValueId) => valueOf(s.bodies.get(id)!.derived, key);
const codes = (s: Solution, id: string) => s.bodies.get(id)!.warnings.map((w) => w.code);

describe("decimals", () => {
	it("parses typed text exactly", () => {
		expect(parseDecimal("1.989e30")).toEqual({ m: 1989, e: 27 });
		expect(parseDecimal("-0.0167")).toEqual({ m: -167, e: -4 });
		expect(parseDecimal("1.50")).toEqual({ m: 150, e: -2 });
		expect(parseDecimal("6 371")).toEqual({ m: 6371, e: 0 });
		expect(parseDecimal("0")).toEqual({ m: 0, e: 0 });
		expect(parseDecimal("2×10^30")).toEqual({ m: 2, e: 30 });
		for (const bad of ["", ".", "e5", "1.2.3", "abc", "12345678901234567890"]) expect(parseDecimal(bad), bad).toBeNull();
	});

	it("formats them back as typed", () => {
		for (const t of ["1.50", "-0.0167", "365.25", "6371", "0", "1.989e30", "1.6e-19"]) expect(formatDecimal(parseDecimal(t)!)).toBe(t);
	});

	it("rounds computed values", () => {
		expect(toDecimal(365.256363004, 9)).toEqual({ m: 365256363, e: -6 });
		expect(toDecimal(2.5e40, 6)).toEqual({ m: 25, e: 39 });
	});

	it("converts units, magnitudes included", () => {
		expect(toSI(q(1, 0, "au"))).toBe(AU);
		expect(toSI(q(2, 0, "earthDay"))).toBe(172_800);
		near(toSI(q(474, -2, "bolometricMagnitude")), 3.828e26, 1e-9);
		near(toSI(q(-526, -2, "bolometricMagnitude")), 3.828e30, 1e-9);
	});
});

describe("Kepler's equation", () => {
	it("solves for E", () => {
		for (const e of [0, 0.1, 0.5, 0.9, 0.99]) {
			for (const M of [0.1, 1, 3, 5]) {
				const E = eccentricAnomaly(M, e);
				expect(Math.abs(E - e * Math.sin(E) - M)).toBeLessThan(1e-12);
			}
		}
	});
});

describe("solve", () => {
	const s = solve([sun, earth, moon]);

	it("walks each tree from its central body", () => {
		expect(s.systems).toEqual([SUN]);
		expect(s.order).toEqual([SUN, EARTH, MOON]);
		expect(s.bodies.get(SUN)!.children).toEqual([EARTH]);
		expect(s.bodies.get(MOON)!.depth).toBe(2);
		expect(s.bodies.get(MOON)!.system).toBe(SUN);
		near(v(s, SUN, "totalMass"), 1.98892e30 + 5.9722e24 + 7.342e22, 1e-3);
	});

	it("marks each value pinned, default or derived", () => {
		const e = s.bodies.get(EARTH)!.derived.values;
		expect(e.mass!.state).toBe("pinned");
		expect(e.semiMajorAxis!.state).toBe("pinned");
		expect(e.period!.state).toBe("derived");
		expect(e.axialTilt!.state).toBe("pinned");
		expect(e.rotationPeriod!.state).toBe("default");
		const m = s.bodies.get(MOON)!.derived.values;
		expect(m.mass!.state).toBe("default");
		expect(m.semiMajorAxis!.state).toBe("derived");
		expect(v(s, MOON, "age")).toBe(v(s, SUN, "age"));
	});

	it("gives a year from the semi-major axis, the Moon's distance from its period", () => {
		near(v(s, EARTH, "period")! / DAY, 365.25, 1e-3);
		near(v(s, MOON, "semiMajorAxis"), 384_400e3, 2e-3);
		near(v(s, MOON, "synodicPeriod")! / DAY, 29.53, 1e-3);
	});

	it("gives the solar day, and locks the Moon's rotation to its orbit", () => {
		near(v(s, EARTH, "solarDay"), 86_400, 1e-4);
		near(v(s, MOON, "rotationPeriod"), v(s, MOON, "period")!, 1e-12);
		// The Moon's solar day is measured against Earth's year, the year of its light.
		near(v(s, MOON, "solarDay")! / DAY, 29.53, 2e-3);
		expect(s.bodies.get(MOON)!.link).toBe(EARTH);
		expect(s.bodies.get(MOON)!.derived.light).toBe(SUN);
	});

	it("gives orbital angular momentum with the reduced mass", () => {
		near(v(s, EARTH, "orbitalMomentum"), 2.66e40, 5e-3);
	});

	it("gives light, temperature and the greenhouse", () => {
		near(v(s, EARTH, "fluxEarth"), 1, 2e-4);
		near(v(s, EARTH, "equilibriumTemperature"), 255, 5e-3);
		near(v(s, EARTH, "surfaceTemperature"), 288, 5e-3);
		expect(s.bodies.get(EARTH)!.derived.liquidWater).toBe(true);
		expect(s.bodies.get(EARTH)!.derived.traits).toContain("liquidWater");
		expect(s.bodies.get(EARTH)!.derived.traits).toContain("inHabitableZone");
	});

	it("gives Hill and Roche limits", () => {
		near(v(s, EARTH, "hillRadius"), 1.4966e9 * (1 - 0.0167), 1e-2);
		near(v(s, MOON, "rocheLimit"), 9.5e6, 0.1);
		expect(s.bodies.get(MOON)!.derived.decay).toBe("outward");
	});

	it("names the apsides after the parent", () => {
		expect(s.bodies.get(EARTH)!.derived.apsides).toEqual(["Perihelion", "Aphelion"]);
		expect(s.bodies.get(MOON)!.derived.apsides).toEqual(["Perigee", "Apogee"]);
	});

	it("takes a one-input orbit as circular, and says so", () => {
		const one = solve([sun, { ...earth, orbit: { semiMajorAxis: q(1, 0, "au") } }]);
		expect(v(one, EARTH, "eccentricity")).toBe(0);
		expect(one.bodies.get(EARTH)!.derived.values.eccentricity!.state).toBe("default");
		expect(codes(one, EARTH)).toContain("groupIncomplete");
	});

	it("leaves out extra inputs: defaults first, then the oldest pin", () => {
		expect(effectiveInputs(ORBIT_GROUP, ["semiMajorAxis", "period", "eccentricity"], ["period", "eccentricity"]).dropped).toEqual(["semiMajorAxis"]);
		expect(effectiveInputs(ORBIT_GROUP, ["semiMajorAxis", "period", "eccentricity"], ["eccentricity", "semiMajorAxis", "period"]).dropped).toEqual(["semiMajorAxis"]);
		expect(effectiveInputs(ORBIT_GROUP, ["semiMajorAxis"], []).dropped).toEqual([]);
		const over = solve([sun, { ...earth, orbit: { semiMajorAxis: q(1, 0, "au"), period: q(1, 0, "julianYear"), eccentricity: { m: 1, e: -1 }, pinned: ["period", "eccentricity"] } }]);
		expect(codes(over, EARTH)).toContain("groupOverdetermined");
		near(v(over, EARTH, "period"), 365.25 * DAY, 1e-12);
	});
});

describe("warnings", () => {
	it("flags a moon inside the Roche limit, and one beyond the stable part of the Hill sphere", () => {
		const close = solve([sun, earth, { ...moon, orbit: { semiMajorAxis: q(8000, 0, "km") } }]);
		expect(codes(close, MOON)).toContain("insideRoche");
		const far = solve([sun, earth, { ...moon, orbit: { semiMajorAxis: q(14, 8, "m") } }]);
		expect(codes(far, MOON)).toContain("unstable");
	});

	it("flags crossing sibling orbits on both, as errors", () => {
		const mars: BodyRecord = { ...earth, uuid: MARS, name: "Mars", orbit: { semiMajorAxis: q(11, -1, "au"), eccentricity: { m: 2, e: -1 } } };
		const s = solve([sun, earth, mars]);
		for (const id of [EARTH, MARS]) {
			const w = s.bodies.get(id)!.warnings.find((x) => x.code === "orbitsCross");
			expect(w?.severity).toBe("error");
		}
	});

	it("flags loops, missing parents and heavy satellites", () => {
		const loopA: BodyRecord = { ...earth, uuid: uuid(20), name: "A", parent: uuid(21) };
		const loopB: BodyRecord = { ...earth, uuid: uuid(21), name: "B", parent: uuid(20) };
		const orphan: BodyRecord = { ...earth, uuid: uuid(22), name: "C", parent: uuid(99) };
		const heavy: BodyRecord = { ...moon, bulk: { mass: q(2, 0, "earthMass"), radius: q(1, 0, "earthRadius") } };
		const s = solve([sun, earth, heavy, loopA, loopB, orphan]);
		expect(codes(s, uuid(20))).toContain("loop");
		expect(codes(s, uuid(22))).toContain("parentMissing");
		expect(codes(s, MOON)).toContain("heavierThanParent");
		expect(codes(s, MOON)).toContain("binaryLike");
		expect(s.order).toEqual([SUN, EARTH, MOON, uuid(20), uuid(21), uuid(22)]);
	});

	it("keeps artificial and handwave bodies free of warnings and hints, not errors", () => {
		const probe: BodyRecord = { uuid: PROBE, name: "Probe", class: "minor", subtype: "asteroid", parent: EARTH, origin: "artificial", bulk: { mass: q(1000, 0, "kg") }, orbit: { semiMajorAxis: q(6500, 0, "km") } };
		const s = solve([sun, earth, probe]);
		expect(s.bodies.get(PROBE)!.warnings.every((w) => w.severity === "error")).toBe(true);
		const handwave = solve([sun, earth, { ...moon, handwave: true, orbit: { semiMajorAxis: q(8000, 0, "km") } }]);
		expect(codes(handwave, MOON)).not.toContain("insideRoche");
	});

	it("flags a pinned value far from its model as a hint", () => {
		const big: BodyRecord = { ...sun, bulk: { mass: q(1, 0, "solarMass"), radius: q(2, 0, "solarRadius"), pinned: ["mass", "radius"] } };
		const s = solve([big]);
		const r = s.bodies.get(SUN)!.derived.values.radius!;
		expect(r.state).toBe("pinned");
		near(r.model, 6.957e8, 0.05);
		const w = s.bodies.get(SUN)!.warnings.find((x) => x.code === "pinnedFar");
		expect(w?.severity).toBe("hint");
		expect(w?.field).toBe("radius");
	});
});

describe("belts", () => {
	it("gives a belt's periods and the gaps its massive siblings open", () => {
		const jupiter: BodyRecord = { uuid: MARS, name: "Jupiter", class: "giant", subtype: "gasGiant", parent: SUN, bulk: { mass: q(1, 0, "jupiterMass") }, orbit: { semiMajorAxis: q(52026, -4, "au"), eccentricity: { m: 489, e: -4 } } };
		const belt: BodyRecord = { uuid: BELT, name: "Main belt", class: "belt", subtype: "belt", parent: SUN, belt: { innerRadius: q(21, -1, "au"), outerRadius: q(33, -1, "au"), mass: q(239, 19, "kg"), composition: "rock" } };
		const s = solve([sun, earth, jupiter, belt]);
		near(v(s, BELT, "innerPeriod")! / (365.25 * DAY), 3.04, 1e-2);
		const gaps = s.bodies.get(BELT)!.derived.resonances.map((r) => `${r.p}:${r.q}`);
		expect(gaps).toEqual(expect.arrayContaining(["3:1", "5:2", "7:3", "2:1"]));
		const kirkwood = s.bodies.get(BELT)!.derived.resonances.find((r) => r.p === 3 && r.q === 1)!;
		near(kirkwood.distance / AU, 2.5, 1e-2);
		expect(s.bodies.get(SUN)!.children).toEqual([EARTH, BELT, MARS]);
		expect(positionOf(s, BELT, 10)).toEqual([0, 0, 0]);
	});
});

describe("positions", () => {
	it("moves along the orbit and through parents", () => {
		const circular: BodyRecord = { ...earth, orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 0, e: 0 } } };
		const s = solve([sun, circular, moon]);
		const year = v(s, EARTH, "period")!;
		const p0 = positionOf(s, EARTH, 0)!;
		const pq = positionOf(s, EARTH, year / 4)!;
		near(p0[0], AU, 1e-12);
		expect(Math.abs(p0[1])).toBeLessThan(1);
		near(pq[1], AU, 1e-9);
		expect(Math.abs(pq[0])).toBeLessThan(1e-6 * AU);
		const all = positions(s, SUN, 10);
		expect([...all.keys()]).toEqual([SUN, EARTH, MOON]);
		expect(all.get(SUN)).toEqual([0, 0, 0]);
		near(distance(all.get(EARTH)!, all.get(MOON)!), v(s, MOON, "semiMajorAxis")!, 0.06);
	});

	it("measures a moon's orbit from its parent's equator", () => {
		const tilted: BodyRecord = { ...earth, orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 0, e: 0 } }, spin: { period: q(1, 0, "earthDay"), axialTilt: { m: 90, e: 0 } } };
		const flatMoon: BodyRecord = { ...moon, orbit: { semiMajorAxis: q(384400, 0, "km"), eccentricity: { m: 0, e: 0 } } };
		const s = solve([sun, tilted, flatMoon]);
		// An equatorial orbit around a body tipped on its side runs out of the ecliptic.
		let zMax = 0;
		const P = v(s, MOON, "period")!;
		for (let i = 0; i < 16; i++) {
			const e = positionOf(s, EARTH, (i * P) / 16)!, m = positionOf(s, MOON, (i * P) / 16)!;
			zMax = Math.max(zMax, Math.abs(m[2] - e[2]));
		}
		near(zMax, 384_400e3, 0.02);
	});

	it("measures tilt from the normal of the body's own orbit, and none for the central body", () => {
		const tipped: BodyRecord = { ...sun, spin: { period: q(25, 0, "earthDay"), axialTilt: { m: 40, e: 0 } } };
		const inclined: BodyRecord = { ...earth, orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 0, e: 0 }, inclination: { m: 30, e: 0 } }, spin: { period: q(1, 0, "earthDay"), axialTilt: { m: 10, e: 0 }, tiltDirection: { m: 90, e: 0 } } };
		const s = solve([tipped, inclined]);
		expect(v(s, SUN, "axialTilt")).toBe(0);
		expect(v(s, EARTH, "tropics")).toBeCloseTo(10, 9);
	});

	it("draws an orbit through the body's place, finest next to it", () => {
		const s = solve([sun, earth, moon]);
		const t = 123.4 * DAY;
		const all = positions(s, SUN, t);
		const path = orbitAround(s.bodies.get(MOON)!, all.get(EARTH)!, t)!;
		const m = all.get(MOON)!;
		expect(path[0]).toEqual(m);
		expect(path.at(-1)).toEqual(m);
		// The first step is a 4096th of the 96 even ones.
		const a = v(s, MOON, "semiMajorAxis")!;
		expect(distance(path[0]!, path[1]!)).toBeLessThan((a * 2 * Math.PI) / 96 / 2000);
		for (const p of path) near(distance(p, all.get(EARTH)!), a, 0.1);
	});
});

describe("calendar instants", () => {
	it("finds when a mean longitude is next 0", () => {
		expect(meanLongitudeZero(0, 365)).toBe(0);
		expect(meanLongitudeZero(-90, 365)).toBeCloseTo(91.25, 12);
		expect(meanLongitudeZero(90, 365)).toBeCloseTo(273.75, 12);
		expect(meanLongitudeZero(450, 365)).toBeCloseTo(273.75, 12);
	});

	it("finds the next mean conjunction at the synodic rate", () => {
		// The satellite already opposite its parent's longitude: a new moon now.
		expect(meanConjunction(180, 27, 0, 365)).toBe(0);
		const synodic = 1 / (1 / 27 - 1 / 365);
		// A quarter turn short of conjunction: a quarter of a synodic month to go.
		expect(meanConjunction(90, 27, 0, 365)).toBeCloseTo(synodic / 4, 9);
		// A satellite slower than its parent closes the gap the other way.
		expect(meanConjunction(90, 400, 0, 365)).toBeCloseTo((3 / 4) / (1 / 365 - 1 / 400), 6);
		expect(meanConjunction(0, 365, 0, 365)).toBeNull();
	});
});
