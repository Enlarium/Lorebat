// The models against the anchors docs/astronomy/physics/README.md gives, and real bodies.
import { describe, expect, it } from "vitest";
import type { BodyRecord, BulkField, GroupSpec, OrbitField } from "../src/kernels/orbits/index.js";
import {
	AU,
	FIELD_CATALOG,
	FIELD_VALUES,
	helpFor,
	VALUE_CATALOG,
	blackbodyColor,
	bulkGroup,
	CLIMATE_GROUP,
	EARTH_MASS,
	EARTH_RADIUS,
	eventHorizon,
	flattening,
	frostLine,
	giantRadius,
	habitableZone,
	internalHeat,
	isco,
	JUPITER_MASS,
	JUPITER_MEAN_RADIUS,
	ORBIT_GROUP,
	pin,
	release,
	resonanceDistance,
	rotationFromSolarDay,
	schwarzschildRadius,
	solarDay,
	solve,
	spectralClass,
	stefanBoltzmann,
	tidalHeating,
	validSets,
	valueOf,
	whiteDwarfRadius,
	dryRadius,
	SOLAR_LUMINOSITY,
	SOLAR_MASS,
	type Solution,
	type ValueId,
} from "../src/kernels/orbits/index.js";
import { uuid } from "./helpers.js";

const DAY = 86_400;
const YEAR = 365.25 * DAY;
const GYR = 1e9 * YEAR;
const q = <U extends string>(m: number, e: number, unit: U) => ({ m, e, unit });
const near = (x: number | null | undefined, want: number, rel = 1e-2) => {
	expect(x).not.toBeNull();
	expect(x).toBeDefined();
	expect(Math.abs(x! - want) / Math.abs(want)).toBeLessThan(rel);
};
const v = (s: Solution, id: string, key: ValueId) => valueOf(s.bodies.get(id)!.derived, key);

const SUN = uuid(1), EARTH = uuid(2), MOON = uuid(3), JUPITER = uuid(4), IO = uuid(5), MERCURY = uuid(6), VENUS = uuid(7), MARS = uuid(8), PHOBOS = uuid(9);
const sun: BodyRecord = { uuid: SUN, name: "Sun", class: "star", parent: null, age: q(46, -1, "gigayear"), bulk: { mass: q(1, 0, "solarMass") } };

describe("stars", () => {
	const s = solve([sun]);
	it("models the Sun from its mass", () => {
		near(v(s, SUN, "temperature"), 5772, 0.03);
		near(v(s, SUN, "luminosity"), SOLAR_LUMINOSITY, 0.03);
		near(v(s, SUN, "mainSequenceLifetime")! / GYR, 10, 0.05);
		expect(s.bodies.get(SUN)!.derived.spectralType).toMatch(/^G\d(\.\d)? V$/);
		expect(s.bodies.get(SUN)!.derived.lifeStage).toBe("mainSequence");
	});

	it("gives the habitable zone and frost line", () => {
		const hz = habitableZone(SOLAR_LUMINOSITY, 5772)!;
		expect(hz.model).toBe("kopparapu");
		near(hz.inner / AU, 0.95, 0.05);
		near(hz.outer / AU, 1.67, 0.05);
		near(frostLine(SOLAR_LUMINOSITY)! / AU, 2.7, 1e-9);
		expect(habitableZone(SOLAR_LUMINOSITY, 2000)!.model).toBe("simple");
	});

	it("solves the third of luminosity, radius and temperature", () => {
		const r = stefanBoltzmann(6.957e8, null, 5772);
		near(r.L, SOLAR_LUMINOSITY, 2e-3);
	});

	it("names spectral classes, brown dwarfs included", () => {
		expect(spectralClass(5772)).toBe("G2.8");
		expect(spectralClass(6110)).toBe("F9.2");
		expect(spectralClass(5840)).toBe("G2");
		expect(spectralClass(6000)).toBe("F9.9");
		expect(spectralClass(9940)).toMatch(/^A/);
		expect(spectralClass(3000)).toMatch(/^M/);
		expect(spectralClass(1500)).toMatch(/^L|^T/);
	});

	it("colours blackbodies", () => {
		const hex = (T: number) => parseInt(blackbodyColor(T)!.slice(1), 16);
		const red = (x: number) => x >> 16, blue = (x: number) => x & 255;
		expect(red(hex(3000))).toBeGreaterThan(blue(hex(3000)));
		expect(blue(hex(20000))).toBeGreaterThan(red(hex(20000)));
	});

	it("ends old stars, and suggests what they leave", () => {
		const old = solve([{ ...sun, age: q(12, 0, "gigayear") }]);
		expect(old.bodies.get(SUN)!.derived.lifeStage).toBe("ended");
		expect(old.bodies.get(SUN)!.derived.remnantFate).toBe("whiteDwarf");
		expect(old.bodies.get(SUN)!.warnings.map((w) => w.code)).toContain("starEnded");
	});
});

describe("remnants", () => {
	it("gives Sirius B's radius", () => {
		near(whiteDwarfRadius(1.02 * SOLAR_MASS)! / 1e3, 5_800, 0.1);
	});

	it("puts a black hole's innermost stable orbit at 3 r_s", () => {
		const m = 10 * SOLAR_MASS;
		near(eventHorizon(m, 0), schwarzschildRadius(m)!, 1e-12);
		near(isco(m, 0), 3 * schwarzschildRadius(m)!, 1e-12);
		expect(isco(m, 0.9)!).toBeLessThan(isco(m, 0)!);
	});
});

describe("giants", () => {
	it("models Jupiter", () => {
		near(giantRadius(JUPITER_MASS)! / JUPITER_MEAN_RADIUS, 1, 0.1);
		near(internalHeat(JUPITER_MASS, 4.6 * GYR), 3.3e17, 0.5);
		near(flattening(JUPITER_MASS, JUPITER_MEAN_RADIUS, 9.925 * 3600, 0.254), 0.065, 0.1);
	});
});

describe("terrestrial bodies", () => {
	it("models Earth's radius from its core", () => {
		near(dryRadius(EARTH_MASS, 0.325)! / EARTH_RADIUS, 1, 0.05);
	});

	it("gives Earth's flattening", () => {
		near(flattening(EARTH_MASS, EARTH_RADIUS, 86_164, 0.3307), 0.0034, 0.1);
	});

	it("heats Io by its tides", () => {
		const E = tidalHeating(0.015, 1.898e27, 1.8216e6, 4.217e8, 0.0041, 1.769 * DAY)!;
		expect(E).toBeGreaterThan(3e13);
		expect(E).toBeLessThan(3e14);
	});
});

describe("rotation", () => {
	const earth: BodyRecord = { uuid: EARTH, name: "Earth", class: "terrestrial", parent: SUN, bulk: { mass: q(1, 0, "earthMass"), radius: q(1, 0, "earthRadius") }, orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 167, e: -4 } }, spin: { period: q(86164, 0, "s") } };
	const mercury: BodyRecord = { uuid: MERCURY, name: "Mercury", class: "terrestrial", parent: SUN, bulk: { mass: q(553, -4, "earthMass"), radius: q(2440, 0, "km") }, orbit: { semiMajorAxis: q(387, -3, "au"), eccentricity: { m: 206, e: -3 } }, spin: { mode: "resonant", resonance: { p: 3, q: 2 } } };
	const venus: BodyRecord = { uuid: VENUS, name: "Venus", class: "terrestrial", parent: SUN, bulk: { mass: q(815, -3, "earthMass"), radius: q(6052, 0, "km") }, orbit: { semiMajorAxis: q(723, -3, "au"), eccentricity: { m: 7, e: -3 } }, spin: { period: q(243025, -3, "earthDay"), axialTilt: { m: 1774, e: -1 } } };
	const s = solve([sun, earth, mercury, venus]);

	it("spins Mercury three times in two orbits", () => {
		near(v(s, MERCURY, "rotationPeriod")! / DAY, 58.6, 0.01);
		near(v(s, MERCURY, "solarDay")! / DAY, 176, 0.01);
		expect(s.bodies.get(MERCURY)!.derived.traits).toContain("resonance");
	});

	it("gives Venus its retrograde solar day", () => {
		near(v(s, VENUS, "solarDay")! / DAY, 116.75, 0.01);
	});

	it("round-trips the solar day on both branches", () => {
		const Ty = YEAR;
		for (const P of [0.5 * DAY, 3 * YEAR]) {
			const Ts = solarDay(P, Ty, false)!;
			expect(rotationFromSolarDay(Ts, Ty, false, P > Ty)).toBeCloseTo(P, -1);
		}
		// Retrograde: 1/T_sol = 1/P + 1/T_orb.
		const P = rotationFromSolarDay(DAY, YEAR, true, false) as number;
		near(P, (DAY * YEAR) / (YEAR - DAY), 1e-12);
		near(solarDay(P, YEAR, true), DAY, 1e-12);
	});
});

describe("tides", () => {
	it("moves the Moon outward and Phobos inward", () => {
		const earth: BodyRecord = { uuid: EARTH, name: "Earth", class: "terrestrial", parent: SUN, bulk: { mass: q(1, 0, "earthMass"), radius: q(1, 0, "earthRadius") }, orbit: { semiMajorAxis: q(1, 0, "au") }, spin: { period: q(86164, 0, "s") } };
		const moon: BodyRecord = { uuid: MOON, name: "Moon", class: "terrestrial", parent: EARTH, bulk: { mass: q(123, -4, "earthMass"), radius: q(1737, 0, "km") }, orbit: { semiMajorAxis: q(384400, 0, "km") }, spin: { mode: "locked" } };
		const mars: BodyRecord = { uuid: MARS, name: "Mars", class: "terrestrial", parent: SUN, bulk: { mass: q(107, -3, "earthMass"), radius: q(3390, 0, "km") }, orbit: { semiMajorAxis: q(1524, -3, "au") }, spin: { period: q(24623, -3, "h") } };
		const phobos: BodyRecord = { uuid: PHOBOS, name: "Phobos", class: "minor", subtype: "smallMoon", parent: MARS, axes: { a: q(13, 0, "km"), b: q(114, -1, "km"), c: q(91, -1, "km") }, bulk: { density: q(1876, 0, "kgPerM3") }, orbit: { semiMajorAxis: q(9376, 0, "km") }, spin: { mode: "locked" } };
		const s = solve([sun, earth, moon, mars, phobos]);
		expect(s.bodies.get(MOON)!.derived.decay).toBe("outward");
		expect(s.bodies.get(PHOBOS)!.derived.decay).toBe("inward");
	});
});

describe("belts", () => {
	it("puts the Kirkwood gap at 2.5 au and the Plutinos at 39.4 au", () => {
		near(resonanceDistance(5.2026 * AU, 3, 1) / AU, 2.5, 0.01);
		near(resonanceDistance(30.07 * AU, 2, 3) / AU, 39.4, 0.01);
	});
});

describe("Io", () => {
	it("is tidally heated in the solved system", () => {
		const jupiter: BodyRecord = { uuid: JUPITER, name: "Jupiter", class: "giant", subtype: "gasGiant", parent: SUN, bulk: { mass: q(1, 0, "jupiterMass") }, orbit: { semiMajorAxis: q(52026, -4, "au") }, spin: { period: q(9925, -3, "h") } };
		const io: BodyRecord = { uuid: IO, name: "Io", class: "terrestrial", parent: JUPITER, bulk: { mass: q(8932, 19, "kg"), radius: q(18216, -1, "km") }, orbit: { semiMajorAxis: q(421700, 0, "km"), eccentricity: { m: 41, e: -4 } }, spin: { mode: "locked" }, tidalResponse: { m: 15, e: -3 } };
		const s = solve([sun, jupiter, io]);
		expect(s.bodies.get(IO)!.derived.traits).toContain("tidallyHeated");
		near(v(s, JUPITER, "flattening"), 0.065, 0.15);
	});
});

describe("solving groups", () => {
	it("enumerates the valid input sets", () => {
		expect(validSets(ORBIT_GROUP).length).toBe(9);
		expect(validSets(CLIMATE_GROUP).length).toBe(4);
		expect(validSets(bulkGroup("remnant", "blackHole"))).toEqual([["mass"]]);
	});

	it("releases defaults, never pins", () => {
		const r = pin(ORBIT_GROUP, { inputs: ["semiMajorAxis", "eccentricity"], pinned: ["eccentricity"] }, "period");
		expect(r.released).toEqual(["semiMajorAxis"]);
		expect(r.blockedBy).toEqual([]);
		const back = release(ORBIT_GROUP, r, "period");
		expect(back.kept).toBe(true);
	});

	it("blocks a field the pins already fix", () => {
		// Two pins fix the orbit; either one makes way when unpinned.
		const state = { inputs: ["semiMajorAxis", "eccentricity"] as OrbitField[], pinned: ["eccentricity", "semiMajorAxis"] as OrbitField[] };
		const r = pin(ORBIT_GROUP, state, "apoapsis");
		expect(r.blockedBy).toEqual(["eccentricity", "semiMajorAxis"]);
		expect(r.inputs).toEqual(state.inputs);
		expect(r.pinned).toEqual(state.pinned);
		// One pin is enough to block what no valid pair holds with it.
		expect(pin(ORBIT_GROUP, { inputs: ["semiMajorAxis", "eccentricity"], pinned: ["semiMajorAxis"] }, "period").blockedBy).toEqual(["semiMajorAxis"]);
		const rocky = bulkGroup("terrestrial");
		expect(pin(rocky, { inputs: ["mass", "radius"], pinned: ["mass", "radius"] }, "coreMassFraction").blockedBy).toEqual(["mass", "radius"]);
		expect(pin(CLIMATE_GROUP, { inputs: ["opticalDepth"], pinned: ["opticalDepth"] }, "warming").blockedBy).toEqual(["opticalDepth"]);
		// A pinned field can still be typed over.
		expect(pin(CLIMATE_GROUP, { inputs: ["opticalDepth"], pinned: ["opticalDepth"] }, "opticalDepth").blockedBy).toEqual([]);
	});

	it("recovers Earth from any valid pin set", () => {
		const earth: BodyRecord = { uuid: EARTH, name: "Earth", class: "terrestrial", parent: SUN, bulk: { mass: q(1, 0, "earthMass"), coreMassFraction: { m: 325, e: -3 } }, orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 167, e: -4 } } };
		const base = solve([sun, earth]);
		const SI_UNIT: Partial<Record<BulkField, string>> = { mass: "kg", radius: "m", density: "kgPerM3", gravity: "mPerS2", escapeVelocity: "mPerS" };
		const VALUE: Partial<Record<BulkField, ValueId>> = { mass: "mass", radius: "radius", density: "density", gravity: "surfaceGravity", escapeVelocity: "escapeVelocity", coreMassFraction: "coreMassFraction", waterFraction: "waterFraction" };
		const exact = (x: number) => {
			const e = Math.floor(Math.log10(Math.abs(x))) - 14;
			return { m: Math.round(x / 10 ** e), e };
		};
		const spec: GroupSpec<BulkField> = bulkGroup("terrestrial");
		let tried = 0;
		for (const set of validSets(spec)) {
			if (set.includes("waterFraction")) continue;
			const bulk: Record<string, unknown> = {};
			for (const f of set) {
				const x = v(base, EARTH, VALUE[f]!)!;
				bulk[f] = SI_UNIT[f] ? { ...exact(x), unit: SI_UNIT[f] } : exact(x);
			}
			const s = solve([sun, { ...earth, bulk }]);
			for (const id of ["mass", "radius", "density", "surfaceGravity"] as const) near(v(s, EARTH, id), v(base, EARTH, id)!, 1e-9);
			tried++;
		}
		expect(tried).toBeGreaterThan(5);
	});
});

describe("field help", () => {
	it("has an entry for every value and editor field, with sources that are links", () => {
		for (const [id, e] of [...Object.entries(VALUE_CATALOG), ...Object.entries(FIELD_CATALOG)]) {
			expect(e.label, id).not.toBe("");
			expect(e.short, id).not.toBe("");
			if (e.source) expect(e.source.url, id).toMatch(/^https:\/\//);
		}
		for (const [path, id] of Object.entries(FIELD_VALUES)) expect(helpFor(path), path).toBe(VALUE_CATALOG[id]);
		expect(helpFor("nonsense")).toBeNull();
	});
});
