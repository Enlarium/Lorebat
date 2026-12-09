// Eclipses and transits: docs/design/astronomy.md#sky-and-eclipses.
import { describe, expect, it } from "vitest";
import type { BodyRecord } from "../src/kernels/orbits/index.js";
import { discOverlap, findEclipses, occultationsAt, solve } from "../src/kernels/orbits/index.js";
import { uuid } from "./helpers.js";

const DAY_MS = 86_400_000;
const SOL = uuid(1), SUN = uuid(2), EARTH = uuid(3), MOON = uuid(4), VENUS = uuid(5);
const sol: BodyRecord = { uuid: SOL, name: "Sol", kind: "system", parent: null };
const sun: BodyRecord = { uuid: SUN, name: "Sun", kind: "star", parent: SOL, mass: { m: 1, e: 0, unit: "solarMass" }, radius: { m: 1, e: 0, unit: "solarRadius" }, luminosity: { m: 1, e: 0, unit: "solarLuminosity" } };
const earth: BodyRecord = { uuid: EARTH, name: "Earth", kind: "planet", parent: SUN, mass: { m: 1, e: 0, unit: "earthMass" }, radius: { m: 6371, e: 0, unit: "km" }, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" } } };
const moon = (inclination: number, km = 384400): BodyRecord => ({
	uuid: MOON,
	name: "Moon",
	kind: "moon",
	parent: EARTH,
	mass: { m: 7342, e: 19, unit: "kg" },
	radius: { m: 17374, e: -1, unit: "km" },
	orbit: { semiMajorAxis: { m: km, e: 0, unit: "km" }, inclination: { m: inclination, e: -3 } },
});
const venus: BodyRecord = { uuid: VENUS, name: "Venus", kind: "planet", parent: SUN, mass: { m: 815, e: -3, unit: "earthMass" }, radius: { m: 6052, e: 0, unit: "km" }, orbit: { semiMajorAxis: { m: 723, e: -3, unit: "au" }, meanAnomaly: { m: 40, e: 0 }, epochDay: 0 } };

describe("discOverlap", () => {
	it("classifies and measures", () => {
		expect(discOverlap(3, 1, 1)).toEqual({ type: "none", coverage: 0 });
		expect(discOverlap(0, 1, 1.1)).toEqual({ type: "total", coverage: 1 });
		const a = discOverlap(0, 1, 0.9);
		expect(a.type).toBe("annular");
		expect(a.coverage).toBeCloseTo(0.81, 12);
		const p = discOverlap(1, 1, 1);
		expect(p.type).toBe("partial");
		expect(p.coverage).toBeCloseTo((2 * Math.PI / 3 - Math.sqrt(3) / 2) / Math.PI, 9);
		expect(discOverlap(1.9999, 1, 1).coverage).toBeLessThan(1e-4);
	});
});

describe("findEclipses", () => {
	it("finds an eclipse every month when the Moon's orbit is in the ecliptic", () => {
		const s = solve([sol, sun, earth, moon(0, 370000)], DAY_MS);
		const month = s.bodies.get(MOON)!.derived.synodicPeriod! / 86_400;
		const r = findEclipses(s, EARTH, 0, 365);
		const solar = r.eclipses.filter((e) => e.kind === "solar");
		const lunar = r.eclipses.filter((e) => e.kind === "lunar");
		expect(solar.length).toBe(Math.floor(365 / month) + (365 % month > solar[0]!.peak ? 1 : 0));
		expect(Math.abs(lunar.length - solar.length)).toBeLessThanOrEqual(1);
		for (let i = 1; i < solar.length; i++) expect(solar[i]!.peak - solar[i - 1]!.peak).toBeCloseTo(month, 3);
		// Central: total from the nearest place, the Moon's disc being larger than the Sun's there.
		for (const e of solar) {
			expect(e.type).toBe("total");
			expect(e.start).toBeLessThan(e.peak);
			expect(e.end).toBeGreaterThan(e.peak);
			expect(e.end - e.start).toBeLessThan(0.3);
		}
		const lunarAfter = lunar.find((e) => e.peak > solar[0]!.peak)!;
		expect(lunarAfter.peak - solar[0]!.peak).toBeCloseTo(month / 2, 2);
		expect(lunarAfter.type).toBe("total");
		expect(lunarAfter.end - lunarAfter.start).toBeGreaterThan(0.1);
		// In progress at the peak, and not between.
		expect(occultationsAt(s, EARTH, solar[0]!.peak).map((o) => o.kind)).toEqual(["solar"]);
		expect(occultationsAt(s, EARTH, solar[0]!.peak + month / 4)).toEqual([]);
		// Farther out, the Moon is too small to cover the Sun.
		const far = solve([sol, sun, earth, moon(0, 400000)], DAY_MS);
		expect(findEclipses(far, EARTH, 0, 60).eclipses.find((e) => e.kind === "solar")!.type).toBe("annular");
	});

	it("finds only eclipse seasons when the Moon's orbit is inclined", () => {
		const s = solve([sol, sun, earth, moon(5145)], DAY_MS);
		const r = findEclipses(s, EARTH, 0, 3 * 365);
		const solar = r.eclipses.filter((e) => e.kind === "solar");
		expect(solar.length).toBeGreaterThanOrEqual(4);
		expect(solar.length).toBeLessThanOrEqual(16);
		expect(solar.some((e) => e.type === "partial")).toBe(true);
	});

	it("finds transits of an inner planet in the same plane", () => {
		const s = solve([sol, sun, earth, venus], DAY_MS);
		const transits = findEclipses(s, EARTH, 0, 2000).eclipses.filter((e) => e.kind === "transit");
		expect(transits.length).toBe(3);
		expect((transits[1]!.peak - transits[0]!.peak) * 86_400).toBeCloseTo(s.bodies.get(VENUS)!.derived.period! / (1 - s.bodies.get(VENUS)!.derived.period! / s.bodies.get(EARTH)!.derived.period!), -3);
		expect(transits[0]!.type).toBe("annular");
		expect(transits[0]!.coverage).toBeLessThan(0.002);
	});

	it("stops at its cap", () => {
		const s = solve([sol, sun, earth, moon(0)], DAY_MS);
		const r = findEclipses(s, EARTH, 0, 365 * 100);
		expect(r.truncated).toBe(true);
		expect(r.eclipses.length).toBe(500);
		expect(r.until).toBe(r.eclipses.at(-1)!.peak);
	});
});
