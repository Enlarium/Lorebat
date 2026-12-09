// The orbits kernel against the real Solar System: docs/design/astronomy.md#derived-values.
import { describe, expect, it } from "vitest";
import type { BodyRecord } from "../src/kernels/orbits/index.js";
import {
	AU,
	composition,
	distance,
	eccentricAnomaly,
	formatDecimal,
	meanConjunction,
	meanLongitudeZero,
	parseDecimal,
	positionOf,
	positions,
	solve,
	toDecimal,
	toSI,
} from "../src/kernels/orbits/index.js";
import { uuid } from "./helpers.js";

const DAY = 86_400;
const DAY_MS = 86_400_000;
const SOL = uuid(1), SUN = uuid(2), EARTH = uuid(3), MOON = uuid(4), MARS = uuid(5), PROBE = uuid(6);

const sol: BodyRecord = { uuid: SOL, name: "Sol", kind: "system", parent: null };
const sun: BodyRecord = {
	uuid: SUN,
	name: "Sun",
	kind: "star",
	parent: SOL,
	mass: { m: 1, e: 0, unit: "solarMass" },
	radius: { m: 1, e: 0, unit: "solarRadius" },
	luminosity: { m: 1, e: 0, unit: "solarLuminosity" },
};
const earth: BodyRecord = {
	uuid: EARTH,
	name: "Earth",
	kind: "planet",
	parent: SUN,
	mass: { m: 1, e: 0, unit: "earthMass" },
	radius: { m: 6371, e: 0, unit: "km" },
	albedo: { m: 306, e: -3 },
	orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, eccentricity: { m: 167, e: -4 } },
	spin: { period: { m: 86164, e: 0, unit: "s" }, inertiaFactor: { m: 3307, e: -4 } },
};
const moon: BodyRecord = {
	uuid: MOON,
	name: "Moon",
	kind: "moon",
	parent: EARTH,
	mass: { m: 7342, e: 19, unit: "kg" },
	radius: { m: 17374, e: -1, unit: "km" },
	orbit: { period: { m: 27321661, e: -6, unit: "earthDay" }, eccentricity: { m: 549, e: -4 } },
};

const near = (x: number | null, want: number, rel = 1e-3) => {
	expect(x).not.toBeNull();
	expect(Math.abs(x! - want) / Math.abs(want)).toBeLessThan(rel);
};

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

	it("converts units, local days included", () => {
		expect(toSI({ m: 1, e: 0, unit: "au" }, DAY_MS)).toBe(AU);
		expect(toSI({ m: 2, e: 0, unit: "localDay" }, 90_000_000)).toBe(180_000);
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
	const s = solve([sol, sun, earth, moon], DAY_MS);
	const de = s.bodies.get(EARTH)!.derived;
	const dm = s.bodies.get(MOON)!.derived;

	it("orders the tree and derives children", () => {
		expect(s.systems).toEqual([SOL]);
		expect(s.order).toEqual([SOL, SUN, EARTH, MOON]);
		expect(s.bodies.get(SUN)!.children).toEqual([EARTH]);
		expect(s.bodies.get(MOON)!.depth).toBe(3);
		near(s.bodies.get(SOL)!.derived.totalMass, 1.98841e30 + 5.97217e24 + 7.342e22, 1e-9);
	});

	it("gives a year from the semi-major axis", () => {
		near(de.period! / DAY, 365.2564, 1e-5);
	});

	it("gives the Moon's distance from its period", () => {
		near(dm.semiMajorAxis!, 384_399_000, 2e-3);
	});

	it("gives the synodic month", () => {
		near(dm.synodicPeriod! / DAY, 29.5306, 1e-4);
	});

	it("gives the solar day", () => {
		near(de.solarDay!, 86_400, 1e-3);
	});

	it("gives orbital and spin angular momentum", () => {
		// The Earth–Moon pair orbits the Sun, so L uses the pair's mass.
		near(de.orbitalMomentum!, 2.66e40 * 1.0123, 5e-3);
		// Earth's I = 0.3307 m r², so 5.86e33; the often quoted 7.07e33 assumes a uniform sphere.
		near(de.spinMomentum!, 5.86e33, 5e-3);
	});

	it("round-trips the other member of each pair", () => {
		const alt: BodyRecord = {
			...earth,
			orbit: { period: { m: 36525636, e: -5, unit: "earthDay" }, angularMomentum: { m: Math.round(de.orbitalMomentum! / 1e30), e: 30, unit: "kgm2s" } },
			spin: { angularMomentum: { m: Math.round(de.spinMomentum! / 1e20), e: 20, unit: "kgm2s" }, inertiaFactor: { m: 3307, e: -4 } },
		};
		const t = solve([sol, sun, alt, moon], DAY_MS).bodies.get(EARTH)!.derived;
		near(t.semiMajorAxis!, AU, 1e-6);
		near(t.eccentricity!, 0.0167, 1e-3);
		near(t.rotationPeriod!, 86164, 1e-6);
	});

	it("takes a circular orbit's rounded momentum as circular", () => {
		const circular: BodyRecord = { ...earth, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" } } };
		const L = solve([sol, sun, circular], DAY_MS).bodies.get(EARTH)!.derived.orbitalMomentum!;
		const up: BodyRecord = { ...earth, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, angularMomentum: { ...toDecimal(L * 1.000004, 6)!, unit: "kgm2s" } } };
		const t = solve([sol, sun, up], DAY_MS).bodies.get(EARTH)!;
		expect(t.derived.eccentricity).toBe(0);
		expect(t.warnings).toEqual([]);
	});

	it("gives surface values and light", () => {
		near(de.surfaceGravity!, 9.82, 2e-3);
		near(de.escapeVelocity!, 11_186, 2e-3);
		near(de.density!, 5513, 2e-3);
		near(de.insolationEarth!, 1, 1e-9);
		near(de.equilibriumTemperature!, 254, 5e-3);
		const hz = s.bodies.get(SUN)!.derived.habitableZone!;
		near(hz.inner / AU, 0.953, 1e-3);
		near(hz.outer / AU, 1.374, 1e-3);
	});

	it("gives Hill and Roche limits", () => {
		near(de.hillRadius!, 1.47e9, 1e-2);
		near(dm.rocheLimit!, 9_496_000, 1e-2);
		expect(s.bodies.get(MOON)!.warnings).toEqual([]);
	});

	it("leaves out what can't be computed", () => {
		const fantasy: BodyRecord = { uuid: MARS, name: "Red", kind: "planet", parent: SUN, orbit: { period: { m: 687, e: 0, unit: "localDay" } } };
		const bare = Object.fromEntries(Object.entries(sun).filter(([k]) => k !== "mass")) as unknown as BodyRecord;
		const f = solve([sol, bare, fantasy], DAY_MS).bodies.get(MARS)!.derived;
		expect(f.period).toBe(687 * DAY);
		expect(f.semiMajorAxis).toBeNull();
		expect(f.orbitalMomentum).toBeNull();
	});
});

describe("warnings", () => {
	it("flags a moon beyond half the Hill radius and inside the Roche limit", () => {
		const far: BodyRecord = { ...moon, orbit: { semiMajorAxis: { m: 1, e: 9, unit: "m" } } };
		const close: BodyRecord = { ...moon, uuid: PROBE, name: "Close", orbit: { semiMajorAxis: { m: 8000, e: 0, unit: "km" } } };
		const s = solve([sol, sun, earth, far, close], DAY_MS);
		expect(s.bodies.get(MOON)!.warnings.map((w) => w.code)).toEqual(["unstable"]);
		expect(s.bodies.get(PROBE)!.warnings.map((w) => w.code)).toEqual(["insideRoche"]);
	});

	it("flags crossing sibling orbits on both", () => {
		const mars: BodyRecord = { uuid: MARS, name: "Mars", kind: "planet", parent: SUN, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, eccentricity: { m: 5, e: -1 } } };
		const s = solve([sol, sun, earth, mars], DAY_MS);
		expect(s.bodies.get(EARTH)!.warnings.map((w) => w.code)).toEqual(["orbitsCross"]);
		expect(s.bodies.get(MARS)!.warnings.map((w) => w.code)).toEqual(["orbitsCross"]);
	});

	it("flags loops, missing parents, too much momentum and mutual orbits", () => {
		const a: BodyRecord = { uuid: uuid(20), name: "A", kind: "planet", parent: uuid(21) };
		const b: BodyRecord = { uuid: uuid(21), name: "B", kind: "planet", parent: uuid(20) };
		const lost: BodyRecord = { uuid: uuid(22), name: "Lost", kind: "planet", parent: uuid(99) };
		const fast: BodyRecord = { ...earth, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, angularMomentum: { m: 1, e: 42, unit: "kgm2s" } } };
		const twin: BodyRecord = { ...sun, uuid: uuid(23), name: "Twin", orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" } } };
		const primary: BodyRecord = { ...sun, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, meanAnomaly: { m: 180, e: 0 }, epochDay: 0 } };
		const s = solve([sol, primary, twin, fast, a, b, lost], DAY_MS);
		expect(s.bodies.get(uuid(20))!.warnings[0]!.code).toBe("loop");
		expect(s.bodies.get(uuid(22))!.warnings[0]!.code).toBe("parentMissing");
		expect(s.bodies.get(SUN)!.warnings[0]!.code).toBe("mutualOrbit");
		expect(s.order.slice(-3)).toEqual([uuid(20), uuid(21), uuid(22)]);
		const t = solve([sol, sun, fast], DAY_MS);
		expect(t.bodies.get(EARTH)!.warnings[0]!.code).toBe("momentumTooLarge");
	});

	it("computes a circumbinary planet around both central stars", () => {
		const twin: BodyRecord = { ...sun, uuid: uuid(23), name: "Twin" };
		const s = solve([sol, sun, twin, { ...earth, parent: SOL }], DAY_MS);
		near(s.bodies.get(EARTH)!.derived.period! / DAY, 365.2564 / Math.SQRT2, 1e-4);
	});
});

describe("positions", () => {
	it("moves along the orbit and through parents", () => {
		const circular: BodyRecord = { ...earth, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" } } };
		const s = solve([sol, sun, circular, moon], DAY_MS);
		const year = s.bodies.get(EARTH)!.derived.period! / DAY;
		const p0 = positionOf(s, EARTH, 0)!;
		const pq = positionOf(s, EARTH, year / 4)!;
		near(p0[0], AU, 1e-12);
		expect(Math.abs(p0[1])).toBeLessThan(1);
		near(pq[1], AU, 1e-9);
		expect(Math.abs(pq[0])).toBeLessThan(1e-6 * AU);
		const all = positions(s, SOL, 10);
		expect([...all.keys()]).toEqual([SOL, SUN, EARTH, MOON]);
		expect(all.get(SUN)).toEqual([0, 0, 0]);
		near(distance(all.get(EARTH)!, all.get(MOON)!), s.bodies.get(MOON)!.derived.semiMajorAxis!, 0.06);
	});
});

// The user's sample star and planet (docs/design/astronomy.md#stars, #planets).
describe("stars and planets", () => {
	const SYS = uuid(20), STAR = uuid(21), WORLD = uuid(22), SEN = uuid(23);
	const star: BodyRecord = { uuid: STAR, name: "Star", kind: "star", parent: SYS, mass: { m: 108257, e: -5, unit: "solarMass" }, age: { m: 46, e: -1, unit: "gigayear" } };
	const world: BodyRecord = {
		uuid: WORLD,
		name: "World",
		kind: "planet",
		parent: STAR,
		mass: { m: 119358, e: -5, unit: "earthMass" },
		coreMassFraction: { m: 386261, e: -6 },
		albedo: { m: 340136, e: -6 },
		orbit: { semiMajorAxis: { m: 114837, e: -5, unit: "au" }, eccentricity: { m: 120932, e: -7 } },
		spin: { solarDay: { m: 24, e: 0, unit: "h" }, axialTilt: { m: 244116, e: -4 } },
		surfaceTemperature: { m: 13, e: 0, unit: "celsius" },
		atmosphere: {
			pressure: { m: 121904, e: -3, unit: "kPa" },
			gases: [
				{ gas: "N2", fraction: { m: 772798, e: -6 } },
				{ gas: "O2", fraction: { m: 218504, e: -6 } },
				{ gas: "Ar", fraction: { m: 8316, e: -6 } },
				{ gas: "CO2", fraction: { m: 382, e: -6 } },
			],
		},
	};
	const sen: BodyRecord = { uuid: SEN, name: "Sen", kind: "moon", parent: WORLD, mass: { m: 7, e: 22, unit: "kg" }, orbit: { semiMajorAxis: { m: 4, e: 5, unit: "km" } } };
	const s = solve([{ uuid: SYS, name: "Sys", kind: "system", parent: null }, star, world, sen], DAY_MS);
	const st = s.bodies.get(STAR)!.derived.star!;
	const w = s.bodies.get(WORLD)!.derived;
	const GYR = 1e9 * 31_557_600;
	const without = (b: BodyRecord, ...keys: (keyof BodyRecord)[]): BodyRecord => {
		const c: Partial<BodyRecord> = { ...b };
		for (const k of keys) delete c[k];
		return c as BodyRecord;
	};

	it("models a main-sequence star from its mass", () => {
		near(st.radius!.value / 6.957e8, 1.04626, 1e-5);
		near(st.luminosity!.value / 3.828e26, 1.37349, 1e-5);
		expect(st.radius!.source).toBe("model");
		expect(st.temperature!.source).toBe("derived");
		near(st.temperature!.value, 6108.9, 1e-4);
		expect(st.spectralType).toBe("F9.2 V");
		expect(st.colorName).toBe("White");
		near(st.mainSequenceLifetime! / GYR, 7.8819, 1e-5);
		near(st.remainingLifetime! / GYR, 7.8819 - 4.6, 1e-4);
		near(s.bodies.get(STAR)!.derived.habitableZone!.inner / AU, 1.11742, 1e-5);
		near(s.bodies.get(STAR)!.derived.habitableZone!.outer / AU, 1.60981, 1e-5);
		near(st.frostLine! / AU, 5.684, 1e-4);
		near(st.bolometricMagnitude!, 4.74 - 2.5 * Math.log10(1.37349), 1e-5);
	});

	it("solves the third of radius, luminosity and temperature", () => {
		const given: BodyRecord = { ...star, radius: { m: 1, e: 0, unit: "solarRadius" }, temperature: { m: 5772, e: 0, unit: "K" } };
		const r = solve([{ uuid: SYS, name: "Sys", kind: "system", parent: null }, given], DAY_MS).bodies.get(STAR)!.derived.star!;
		expect(r.luminosity!.source).toBe("derived");
		near(r.luminosity!.value / 3.828e26, 1, 1e-3);
		const all: BodyRecord = { ...given, luminosity: { m: 1, e: 0, unit: "solarLuminosity" } };
		const sol = solve([{ uuid: SYS, name: "Sys", kind: "system", parent: null }, all], DAY_MS).bodies.get(STAR)!;
		expect(sol.warnings.map((x) => x.code)).toContain("overdetermined");
	});

	it("solves a composition from any two of [Fe/H], X, Y and Z", () => {
		const base = composition({ metallicity: { m: 2, e: -1 }, hydrogen: { m: 7, e: -1 } });
		if ("error" in base) throw new Error(base.error);
		const { hydrogen: X, helium: Y, metals: Z, metallicity: feh } = base;
		expect(X.value + Y.value + Z.value).toBeCloseTo(1, 12);
		expect(Z.value).toBeCloseTo(0.7 * 0.0181 * 10 ** 0.2, 12);
		const d = (v: number) => toDecimal(v, 15)!;
		for (const pair of [{ metallicity: d(feh.value), helium: d(Y.value) }, { metallicity: d(feh.value), metals: d(Z.value) }, { hydrogen: d(X.value), helium: d(Y.value) }, { helium: d(Y.value), metals: d(Z.value) }]) {
			const c = composition(pair);
			if ("error" in c) throw new Error(c.error);
			expect(c.hydrogen.value).toBeCloseTo(X.value, 10);
			expect(c.metallicity.value).toBeCloseTo(feh.value, 8);
		}
		const solar = composition(undefined);
		if ("error" in solar) throw new Error(solar.error);
		expect(solar.metallicity.value).toBe(0);
		expect(solar.helium.value).toBeCloseTo(0.2485 + 1.5 * solar.metals.value, 12);
		expect("error" in composition({ hydrogen: { m: 8, e: -1 }, helium: { m: 3, e: -1 } })).toBe(true);
		expect("error" in composition({ metallicity: { m: 0, e: 0 }, hydrogen: { m: 7, e: -1 }, helium: { m: 3, e: -1 } })).toBe(true);
	});

	it("models a rocky planet's radius from its core", () => {
		near(w.radius! / 6.371e6, 1.03734, 2e-5);
		near(w.surfaceGravity!, 10.8926, 1e-4);
		expect(w.planet!.planetClass).toBe("terrestrial");
		const back = solve([{ uuid: SYS, name: "Sys", kind: "system", parent: null }, star, { ...without(world, "coreMassFraction"), radius: { m: 660889, e: -2, unit: "km" } }], DAY_MS).bodies.get(WORLD)!.derived.planet!;
		near(back.coreMassFraction!.value, 0.386261, 1e-3);
	});

	it("gives the sidereal day from the solar day, and the climate zones", () => {
		near(w.rotationPeriod! / 3600, 23.9446, 1e-5);
		expect(w.solarDay).toBe(86_400);
		expect(w.planet!.tropics).toBeCloseTo(24.4116, 9);
		expect(w.planet!.polarCircles).toBeCloseTo(65.5884, 9);
	});

	it("derives the greenhouse factor and the atmosphere", () => {
		expect(w.planet!.surfaceTemperature!.value).toBeCloseTo(286.15, 9);
		near(w.planet!.greenhouse!.value, 286.15 / w.equilibriumTemperature!, 1e-12);
		const a = w.planet!.atmosphere!;
		near(a.density!, 1.48559, 1e-3);
		near(a.gases[0]!.partialPressure, 94_204.1, 1e-4);
		near(a.gases[1]!.partialPressure, 26_635.6, 1e-4);
		expect(w.planet!.moons).toEqual([{ uuid: SEN, name: "Sen", major: true }]);
		const byG = solve([{ uuid: SYS, name: "Sys", kind: "system", parent: null }, star, { ...without(world, "surfaceTemperature"), greenhouse: { m: 11, e: -1 } }], DAY_MS).bodies.get(WORLD)!.derived;
		near(byG.planet!.surfaceTemperature!.value, 1.1 * byG.equilibriumTemperature!, 1e-12);
	});

	it("warns about gases that don't add up and temperatures below absolute zero", () => {
		const odd: BodyRecord = { ...world, surfaceTemperature: { m: -300, e: 0, unit: "celsius" }, atmosphere: { pressure: { m: 1, e: 0, unit: "atm" }, gases: [{ gas: "N2", fraction: { m: 5, e: -1 } }] } };
		const codes = solve([{ uuid: SYS, name: "Sys", kind: "system", parent: null }, star, odd], DAY_MS).bodies.get(WORLD)!.warnings.map((x) => x.code);
		expect(codes).toContain("atmosphereSum");
		expect(codes).toContain("belowAbsoluteZero");
	});

	it("models a Sun-like star's activity", () => {
		const sun: BodyRecord = { uuid: STAR, name: "Sun", kind: "star", parent: SYS, mass: { m: 1, e: 0, unit: "solarMass" }, spin: { period: { m: 2538, e: -2, unit: "earthDay" } } };
		const a = solve([{ uuid: SYS, name: "Sys", kind: "system", parent: null }, sun], DAY_MS).bodies.get(STAR)!.derived.star!;
		expect(a.xrayLuminosity!.source).toBe("model");
		expect(a.xrayLuminosity!.value).toBeGreaterThan(1e19);
		expect(a.xrayLuminosity!.value).toBeLessThan(1e21);
		near(a.massLossRate!.value, (2e-14 * 1.98841e30) / 31_557_600, 1e-6);
		expect(a.uvLuminosity!.value / 3.828e26).toBeGreaterThan(0.05);
		expect(a.uvLuminosity!.value / 3.828e26).toBeLessThan(0.2);
		expect(a.magneticField!.value).toBeGreaterThan(0);
		expect(a.spectralType).toBe("G2.8 V");
		expect(a.color).toMatch(/^#[0-9a-f]{6}$/);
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
