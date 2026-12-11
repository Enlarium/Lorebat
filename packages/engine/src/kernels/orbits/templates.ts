// Templates: docs/astronomy/solving.md#templates.
//
// A new body starts with every solving group filled with defaults, so every derived value exists
// from the start. Values are stored as defaults (not pinned): they hold still like pins, and are
// released first when the user pins something else.
import type { BodyClass, BodyDraft, BodySubtype } from "./types.js";

type Fields = Omit<BodyDraft, "name" | "parent">;

const q = <U extends string>(m: number, e: number, unit: U) => ({ m, e, unit });
const dec = (m: number, e: number) => ({ m, e });

export const TEMPLATES = {
	sun: {
		class: "star",
		bulk: { mass: q(1, 0, "solarMass") },
		spin: { period: q(2538, -2, "earthDay"), axialTilt: dec(725, -2) },
	},
	earth: {
		class: "terrestrial",
		bulk: { mass: q(1, 0, "earthMass"), radius: q(1, 0, "earthRadius") },
		orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: dec(167, -4) },
		spin: { solarDay: q(24, 0, "h"), axialTilt: dec(2344, -2) },
		albedo: dec(3, -1),
		climate: { opticalDepth: dec(83, -2) },
		atmosphere: {
			pressure: q(1, 0, "atm"),
			gases: [
				{ gas: "N2", fraction: dec(7808, -4) },
				{ gas: "O2", fraction: dec(2095, -4) },
				{ gas: "Ar", fraction: dec(93, -4) },
				{ gas: "CO2", fraction: dec(4, -4) },
			],
		},
		oceanCoverage: dec(71, -2),
	},
	moon: {
		class: "terrestrial",
		bulk: { mass: q(123, -4, "earthMass"), radius: q(17374, -1, "km") },
		// In the parent's equatorial frame: an orbit in the plane of the parent's own orbit, as the
		// Moon's lies near the ecliptic (its 5° tilt to it is left out).
		orbit: { semiMajorAxis: q(384400, 0, "km"), eccentricity: dec(549, -4), inclination: dec(2344, -2) },
		spin: { mode: "locked", axialTilt: dec(668, -2) },
		albedo: dec(11, -2),
	},
	jupiter: {
		class: "giant",
		subtype: "gasGiant",
		bulk: { mass: q(1, 0, "jupiterMass") },
		orbit: { semiMajorAxis: q(52026, -4, "au"), eccentricity: dec(489, -4) },
		spin: { period: q(9925, -3, "h"), axialTilt: dec(313, -2) },
		albedo: dec(343, -3),
	},
	iceGiant: {
		class: "giant",
		subtype: "iceGiant",
		bulk: { mass: q(171, -1, "earthMass") },
		orbit: { semiMajorAxis: q(3007, -2, "au"), eccentricity: dec(9, -3) },
		spin: { period: q(1611, -2, "h"), axialTilt: dec(2832, -2) },
		albedo: dec(29, -2),
		internalHeat: q(33, 15, "W"),
	},
	brownDwarf: {
		class: "giant",
		subtype: "brownDwarf",
		bulk: { mass: q(30, 0, "jupiterMass") },
		orbit: { semiMajorAxis: q(50, 0, "au"), eccentricity: dec(1, -1) },
		spin: { period: q(5, 0, "h") },
	},
	whiteDwarf: { class: "remnant", subtype: "whiteDwarf", bulk: { mass: q(6, -1, "solarMass") } },
	neutronStar: { class: "remnant", subtype: "neutronStar", bulk: { mass: q(14, -1, "solarMass") }, spin: { period: q(1, 0, "s") } },
	blackHole: { class: "remnant", subtype: "blackHole", bulk: { mass: q(10, 0, "solarMass") } },
	asteroid: {
		class: "minor",
		subtype: "asteroid",
		material: "stony",
		axes: { a: q(10, 0, "km"), b: q(8, 0, "km"), c: q(6, 0, "km") },
		bulk: { density: q(2700, 0, "kgPerM3") },
		orbit: { semiMajorAxis: q(27, -1, "au"), eccentricity: dec(1, -1) },
		spin: { period: q(6, 0, "h") },
		albedo: dec(15, -2),
	},
	comet: {
		class: "minor",
		subtype: "comet",
		material: "comet",
		axes: { a: q(5, 0, "km"), b: q(4, 0, "km"), c: q(3, 0, "km") },
		bulk: { density: q(500, 0, "kgPerM3") },
		orbit: { semiMajorAxis: q(18, 0, "au"), eccentricity: dec(97, -2) },
		spin: { period: q(12, 0, "h") },
		albedo: dec(4, -2),
	},
	smallMoon: {
		class: "minor",
		subtype: "smallMoon",
		material: "carbonaceous",
		axes: { a: q(13, 0, "km"), b: q(114, -1, "km"), c: q(91, -1, "km") },
		bulk: { density: q(1876, 0, "kgPerM3") },
		orbit: { semiMajorAxis: q(9376, 0, "km"), eccentricity: dec(151, -4) },
		spin: { mode: "locked" },
		albedo: dec(7, -2),
	},
	belt: {
		class: "belt",
		subtype: "belt",
		belt: { innerRadius: q(21, -1, "au"), outerRadius: q(33, -1, "au"), mass: q(239, 19, "kg"), composition: "rock" },
	},
	ring: {
		class: "belt",
		subtype: "ring",
		belt: { innerRadius: q(67000, 0, "km"), outerRadius: q(140000, 0, "km"), mass: q(15, 18, "kg"), composition: "ice", thickness: q(10, 0, "m") },
	},
} satisfies Record<string, Fields>;

export type TemplateName = keyof typeof TEMPLATES;

/** The template a new body of a class and subtype starts from. */
export function templateFor(cls: BodyClass, subtype?: BodySubtype): TemplateName {
	switch (cls) {
		case "star":
			return "sun";
		case "terrestrial":
			return "earth";
		case "giant":
			return subtype === "iceGiant" ? "iceGiant" : subtype === "brownDwarf" ? "brownDwarf" : "jupiter";
		case "remnant":
			return subtype === "neutronStar" ? "neutronStar" : subtype === "blackHole" ? "blackHole" : "whiteDwarf";
		case "minor":
			return subtype === "comet" ? "comet" : subtype === "smallMoon" ? "smallMoon" : "asteroid";
		case "belt":
			return subtype === "ring" ? "ring" : "belt";
	}
}

/** A deep copy of a template's fields. */
export function template(name: TemplateName): Fields {
	return structuredClone(TEMPLATES[name]) as Fields;
}
