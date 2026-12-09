// The body schema: docs/format/data-model.md#body.
import { describe, expect, it } from "vitest";
import { canonicalText } from "../src/io/canonical.js";
import { validateEntity } from "../src/io/schema.js";
import { uuid } from "./helpers.js";

const header = (n: number) => ({ uuid: uuid(n), type: "body", version: { major: 0, minor: 0, patch: 7 } });
const system = { ...header(1), name: "Sol", kind: "system", parent: null };
const sun = { ...header(2), name: "Sun", kind: "star", parent: uuid(1), mass: { m: 1, e: 0, unit: "solarMass" } };
const earth = {
	...header(3),
	name: "Earth",
	kind: "planet",
	parent: uuid(2),
	mass: { m: 1, e: 0, unit: "earthMass" },
	radius: { m: 6371, e: 0, unit: "km" },
	orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, eccentricity: { m: 167, e: -4 }, meanAnomaly: { m: 0, e: 0 }, epochDay: 0 },
	spin: { period: { m: 2393, e: -2, unit: "h" }, axialTilt: { m: 2344, e: -2 } },
};

describe("body schema", () => {
	it("accepts a system, a star at its centre and an orbiting planet", () => {
		for (const b of [system, sun, earth]) expect(validateEntity(b), b.name).toEqual({ ok: true });
	});

	it("accepts the other member of each pair", () => {
		const other = {
			...earth,
			orbit: { period: { m: 36525, e: -2, unit: "earthDay" }, angularMomentum: { m: 266, e: 38, unit: "kgm2s" } },
			spin: { angularMomentum: { m: 707, e: 31, unit: "kgm2s" }, retrograde: true },
		};
		expect(validateEntity(other)).toEqual({ ok: true });
	});

	it("accepts the star and planet details", () => {
		const star = {
			...sun,
			radius: { m: 1, e: 0, unit: "solarRadius" },
			temperature: { m: 5772, e: 0, unit: "K" },
			composition: { metallicity: { m: 1, e: -1 }, hydrogen: { m: 71, e: -2 } },
			age: { m: 46, e: -1, unit: "gigayear" },
			luminosityVariance: { m: 1, e: -3 },
			activityCycle: { m: 11, e: 0, unit: "julianYear" },
			magneticField: { m: 1, e: 0, unit: "gauss" },
			uvLuminosity: { m: 3, e: 25, unit: "W" },
			xrayLuminosity: { m: 1, e: 20, unit: "W" },
			massLossRate: { m: 2, e: -14, unit: "solarMassPerYear" },
		};
		const { radius, ...rocky } = earth;
		expect(radius).toBeDefined();
		const planet = {
			...rocky,
			coreMassFraction: { m: 325, e: -3 },
			surfaceTemperature: { m: -5, e: 0, unit: "celsius" },
			atmosphere: { pressure: { m: 101325, e: 0, unit: "Pa" }, gases: [{ gas: "N2", fraction: { m: 78, e: -2 } }, { gas: "Unobtainium", fraction: { m: 22, e: -2 }, molarMass: { m: 300, e: 0 } }] },
			appearance: "Blue oceans under white clouds.",
			spin: { solarDay: { m: 24, e: 0, unit: "h" }, axialTilt: { m: 2344, e: -2 } },
		};
		for (const b of [star, planet]) expect(validateEntity(b), b.name).toEqual({ ok: true });
		const { surfaceTemperature, ...noTemperature } = planet;
		expect(surfaceTemperature).toBeDefined();
		expect(validateEntity({ ...noTemperature, greenhouse: { m: 11, e: -1 } })).toEqual({ ok: true });
	});

	it("refuses broken bodies", () => {
		const bad: [string, object][] = [
			["system with a parent", { ...system, parent: uuid(9) }],
			["system with a mass", { ...system, mass: { m: 1, e: 0, unit: "kg" } }],
			["system with an orbit", { ...system, orbit: { period: { m: 1, e: 0, unit: "s" } } }],
			["star without a parent", { ...sun, parent: null }],
			["both a and P", { ...earth, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, period: { m: 1, e: 0, unit: "julianYear" } } }],
			["neither a nor P", { ...earth, orbit: { eccentricity: { m: 1, e: -1 } } }],
			["both e and L", { ...earth, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, eccentricity: { m: 1, e: -1 }, angularMomentum: { m: 1, e: 40, unit: "kgm2s" } } }],
			["both spin period and L", { ...earth, spin: { period: { m: 1, e: 0, unit: "h" }, angularMomentum: { m: 1, e: 30, unit: "kgm2s" } } }],
			["mass in a length unit", { ...earth, mass: { m: 1, e: 0, unit: "au" } }],
			["zero mass", { ...earth, mass: { m: 0, e: 0, unit: "kg" } }],
			["fractional mantissa", { ...earth, mass: { m: 1.5, e: 0, unit: "kg" } }],
			["anomaly without epoch", { ...earth, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, meanAnomaly: { m: 0, e: 0 } } }],
			["unknown kind", { ...earth, kind: "comet" }],
			["radius, luminosity and temperature", { ...sun, radius: { m: 1, e: 0, unit: "solarRadius" }, luminosity: { m: 1, e: 0, unit: "solarLuminosity" }, temperature: { m: 5772, e: 0, unit: "K" } }],
			["radius and core mass fraction", { ...earth, coreMassFraction: { m: 3, e: -1 } }],
			["surface temperature and greenhouse", { ...earth, surfaceTemperature: { m: 288, e: 0, unit: "K" }, greenhouse: { m: 11, e: -1 } }],
			["three composition values", { ...sun, composition: { metallicity: { m: 0, e: 0 }, hydrogen: { m: 7, e: -1 }, helium: { m: 28, e: -2 } } }],
			["spin period and solar day", { ...earth, spin: { period: { m: 1, e: 0, unit: "h" }, solarDay: { m: 1, e: 0, unit: "h" } } }],
			["negative kelvin", { ...sun, temperature: { m: -5, e: 0, unit: "K" } }],
			["unknown gas without molar mass", { ...earth, atmosphere: { pressure: { m: 1, e: 0, unit: "atm" }, gases: [{ gas: "Unobtainium", fraction: { m: 1, e: 0 } }] } }],
			["atmosphere without pressure", { ...earth, atmosphere: { gases: [] } }],
			["system with an atmosphere", { ...system, atmosphere: { pressure: { m: 1, e: 0, unit: "atm" } } }],
		];
		for (const [why, b] of bad) expect(validateEntity(b).ok, why).toBe(false);
	});

	it("writes keys in schema order", () => {
		const shuffled = { spin: earth.spin, orbit: { epochDay: 0, eccentricity: earth.orbit.eccentricity, semiMajorAxis: earth.orbit.semiMajorAxis }, radius: earth.radius, mass: { unit: "earthMass", e: 0, m: 1 }, parent: earth.parent, kind: "planet", name: "Earth", ...header(3) };
		const text = canonicalText(shuffled);
		const keys = [...text.matchAll(/^\t"(\w+)"/gm)].map((m) => m[1]);
		expect(keys).toEqual(["uuid", "type", "version", "name", "kind", "parent", "mass", "radius", "orbit", "spin"]);
		expect(text).toContain('"semiMajorAxis": {\n\t\t\t"m": 1,\n\t\t\t"e": 0,\n\t\t\t"unit": "au"\n\t\t},\n\t\t"eccentricity"');
		expect(text).toContain('"parent": "');
		expect(canonicalText(system)).toContain('"parent": null');
	});
});
