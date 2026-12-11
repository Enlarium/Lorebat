// The body schema: docs/format/data-model/bodies.md.
import { describe, expect, it } from "vitest";
import { canonicalText } from "../src/io/canonical.js";
import { validateEntity } from "../src/io/schema.js";
import { uuid } from "./helpers.js";

const header = (n: number) => ({ uuid: uuid(n), type: "body", version: { major: 0, minor: 0, patch: 9 } });
const q = (m: number, e: number, unit: string) => ({ m, e, unit });
const sun = { ...header(2), name: "Sun", class: "star", parent: null, age: q(46, -1, "gigayear"), bulk: { mass: q(1, 0, "solarMass"), pinned: ["mass"] } };
const earth = {
	...header(3),
	name: "Earth",
	class: "terrestrial",
	parent: uuid(2),
	bulk: { mass: q(1, 0, "earthMass"), radius: q(6371, 0, "km"), pinned: ["mass"] },
	orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 167, e: -4 }, pinned: ["semiMajorAxis"], meanAnomaly: { m: 0, e: 0 }, epoch: 0 },
	spin: { period: q(2393, -2, "h"), axialTilt: { m: 2344, e: -2 } },
};

describe("body schema", () => {
	it("accepts a central star and an orbiting planet", () => {
		for (const b of [sun, earth]) expect(validateEntity(b), b.name).toEqual({ ok: true });
	});

	it("accepts other inputs of each group", () => {
		const other = {
			...earth,
			bulk: { gravity: q(1, 0, "standardGravity"), waterFraction: { m: 1, e: -1 }, coreMassFraction: { m: 3, e: -1 } },
			orbit: { period: q(36525, -2, "earthDay"), periapsis: q(983, -3, "au") },
			spin: { mode: "resonant", resonance: { p: 3, q: 2 }, axialTilt: { m: 177, e: 0 } },
			climate: { surfaceTemperature: q(15, 0, "celsius") },
		};
		expect(validateEntity(other)).toEqual({ ok: true });
	});

	it("accepts the details of each class", () => {
		const star = {
			...sun,
			bulk: { mass: q(1, 0, "solarMass"), luminosity: q(474, -2, "bolometricMagnitude"), spectralType: "G2" },
			metallicity: { m: 1, e: -1 },
			variability: { m: 1, e: -3 },
			activityCycle: { period: q(11, 0, "julianYear") },
			traits: { flareStar: false },
		};
		const planet = {
			...earth,
			atmosphere: { pressure: q(101325, 0, "Pa"), gases: [{ gas: "N2", fraction: { m: 78, e: -2 } }, { gas: "Unobtainium", fraction: { m: 22, e: -2 }, molarMass: { m: 300, e: 0 } }] },
			appearance: "Blue oceans under white clouds.",
			origin: "native",
			oceanCoverage: { m: 71, e: -2 },
			traits: { habitable: true, volcanic: true },
		};
		const giant = { ...earth, name: "Jupiter", class: "giant", subtype: "gasGiant", bulk: { mass: q(1, 0, "jupiterMass") }, internalHeat: q(33, 16, "W"), atmosphere: { gases: [{ gas: "H2", fraction: { m: 1, e: 0 } }] } };
		const dwarf = { ...header(4), name: "Sirius B", class: "remnant", subtype: "whiteDwarf", parent: uuid(2), bulk: { mass: q(102, -2, "solarMass") }, orbit: earth.orbit, coolingAge: q(1, -1, "gigayear") };
		const hole = { ...dwarf, subtype: "blackHole", bulk: { mass: q(10, 0, "solarMass") }, blackHoleSpin: { m: 9, e: -1 }, accretion: { rate: q(1, -8, "solarMassPerYear") } };
		const rock = { ...earth, class: "minor", subtype: "asteroid", material: "stony", axes: { a: q(10, 0, "km"), b: q(8, 0, "km"), c: q(6, 0, "km") }, bulk: { density: q(27, -1, "gPerCm3") } };
		const belt = { ...header(5), name: "Main belt", class: "belt", subtype: "belt", parent: uuid(2), belt: { innerRadius: q(21, -1, "au"), outerRadius: q(33, -1, "au"), mass: q(239, 19, "kg"), composition: "rock" } };
		for (const b of [star, planet, giant, dwarf, hole, rock, belt]) expect(validateEntity(b), b.name).toEqual({ ok: true });
	});

	it("refuses broken bodies", () => {
		const bad: [string, object][] = [
			["central body with an orbit", { ...sun, orbit: earth.orbit }],
			["orbiting body without an orbit", { ...earth, orbit: undefined }],
			["age off the central body", { ...earth, age: q(1, 0, "gigayear") }],
			["belt at the center", { ...sun, class: "belt", subtype: "belt", belt: { innerRadius: q(1, 0, "au"), outerRadius: q(2, 0, "au"), mass: q(1, 20, "kg"), composition: "rock" } }],
			["unknown class", { ...earth, class: "planet" }],
			["old kind field", { ...earth, kind: "planet" }],
			["giant without a subtype", { ...earth, class: "giant" }],
			["star with a terrestrial field", { ...sun, oceanCoverage: { m: 1, e: -1 } }],
			["terrestrial with a star field", { ...earth, metallicity: { m: 0, e: 0 } }],
			["pin of a field the class lacks", { ...sun, bulk: { mass: q(1, 0, "solarMass"), coreMassFraction: { m: 3, e: -1 } } }],
			["mass in a length unit", { ...earth, bulk: { mass: q(1, 0, "au") } }],
			["zero mass", { ...earth, bulk: { mass: q(0, 0, "kg") } }],
			["fractional mantissa", { ...earth, bulk: { mass: q(1.5, 0, "kg") } }],
			["resonant without a resonance", { ...earth, spin: { mode: "resonant" } }],
			["negative kelvin", { ...sun, bulk: { temperature: q(-5, 0, "K") } }],
			["bad spectral type", { ...sun, bulk: { spectralType: "Q5" } }],
			["unknown gas without molar mass", { ...earth, atmosphere: { pressure: q(1, 0, "atm"), gases: [{ gas: "Unobtainium", fraction: { m: 1, e: 0 } }] } }],
			["terrestrial atmosphere without pressure", { ...earth, atmosphere: { gases: [] } }],
			["giant atmosphere with a surface pressure", { ...earth, class: "giant", subtype: "gasGiant", bulk: {}, atmosphere: { pressure: q(1, 0, "atm") } }],
			["retrograde flag", { ...earth, spin: { period: q(1, 0, "h"), retrograde: true } }],
			["trait of another class", { ...earth, traits: { pulsar: true } }],
		];
		for (const [why, b] of bad) expect(validateEntity(JSON.parse(JSON.stringify(b))).ok, why).toBe(false);
	});

	it("writes keys in schema order", () => {
		const shuffled = { spin: earth.spin, orbit: { epoch: 0, pinned: ["semiMajorAxis"], eccentricity: earth.orbit.eccentricity, semiMajorAxis: earth.orbit.semiMajorAxis }, bulk: { pinned: ["mass"], radius: earth.bulk.radius, mass: { unit: "earthMass", e: 0, m: 1 } }, parent: earth.parent, class: "terrestrial", name: "Earth", ...header(3) };
		const text = canonicalText(shuffled);
		const keys = [...text.matchAll(/^\t"(\w+)"/gm)].map((m) => m[1]);
		expect(keys).toEqual(["uuid", "type", "version", "name", "class", "parent", "bulk", "orbit", "spin"]);
		expect(text).toContain('"semiMajorAxis": {\n\t\t\t"m": 1,\n\t\t\t"e": 0,\n\t\t\t"unit": "au"\n\t\t},\n\t\t"eccentricity"');
		expect(text).toContain('"radius": {\n\t\t\t"m": 6371,\n\t\t\t"e": 0,\n\t\t\t"unit": "km"\n\t\t},\n\t\t"pinned"');
		expect(canonicalText(sun)).toContain('"parent": null');
	});
});
