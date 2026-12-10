// Display names for classes, subtypes and derived tags, shared by the wiki panel and the editor.
import type { BodyClass, BodyDraft, BodySubtype, CompositionLabel, LifeStage, Trait, TraitsDraft } from "./types.js";

export const CLASS_LABELS: Record<BodyClass, string> = {
	star: "Star",
	remnant: "Stellar remnant",
	giant: "Giant",
	terrestrial: "Terrestrial body",
	minor: "Minor body",
	belt: "Belt or ring",
};

export const SUBTYPE_LABELS: Record<BodySubtype, string> = {
	whiteDwarf: "White dwarf",
	neutronStar: "Neutron star",
	blackHole: "Black hole",
	gasGiant: "Gas giant",
	iceGiant: "Ice giant",
	brownDwarf: "Brown dwarf",
	asteroid: "Asteroid",
	comet: "Comet",
	smallMoon: "Small moon",
	belt: "Belt",
	ring: "Ring",
};

export const COMPOSITION_LABELS: Record<CompositionLabel, string> = { iron: "Iron world", rocky: "Rocky", ocean: "Ocean world", icy: "Icy" };

export const LIFE_STAGE_LABELS: Record<LifeStage, string> = { mainSequence: "Main sequence", giantBranch: "Giant branch", ended: "Ended" };

export const TRAIT_LABELS: Record<Trait, string> = {
	tidallyLocked: "Tidally locked",
	resonance: "Spin–orbit resonance",
	tidallyHeated: "Tidally heated",
	differentiated: "Differentiated",
	ringed: "Ringed",
	liquidWater: "Liquid water",
	inHabitableZone: "In habitable zone",
	habitable: "Habitable",
	volcanic: "Volcanic",
	captured: "Captured",
	pulsar: "Pulsar",
	flareStar: "Flare star",
	inflated: "Inflated",
	binaryLike: "Binary-like",
};

/** "Gas giant", or the class when there is no subtype. */
export function typeLabel(cls: BodyClass, subtype?: BodySubtype): string {
	return subtype ? SUBTYPE_LABELS[subtype] : CLASS_LABELS[cls];
}

/** The stored fields each class takes, beyond name, parent and the common notes (as the body schema allows). */
export const CLASS_FIELDS: Record<BodyClass, readonly (keyof BodyDraft)[]> = {
	star: ["bulk", "orbit", "spin", "metallicity", "variability", "activityCycle"],
	remnant: ["subtype", "bulk", "orbit", "spin", "magneticField", "coolingAge", "blackHoleSpin", "accretion"],
	giant: ["subtype", "bulk", "orbit", "spin", "albedo", "inertiaFactor", "tidalResponse", "magneticField", "internalHeat", "coreMass", "features", "atmosphere"],
	terrestrial: ["bulk", "orbit", "spin", "albedo", "inertiaFactor", "tidalResponse", "magneticField", "climate", "oceanCoverage", "atmosphere"],
	minor: ["subtype", "material", "axes", "bulk", "orbit", "spin", "albedo", "tidalResponse", "member"],
	belt: ["subtype", "belt"],
};

export const CLASS_SUBTYPES: Record<BodyClass, readonly BodySubtype[]> = {
	star: [],
	remnant: ["whiteDwarf", "neutronStar", "blackHole"],
	giant: ["gasGiant", "iceGiant", "brownDwarf"],
	terrestrial: [],
	minor: ["asteroid", "comet", "smallMoon"],
	belt: ["belt", "ring"],
};

/** The traits the user sets, by class; the rest are derived. */
export const CLASS_TRAITS: Record<BodyClass, readonly (keyof TraitsDraft)[]> = {
	star: ["flareStar"],
	remnant: ["pulsar"],
	giant: [],
	terrestrial: ["habitable", "volcanic", "differentiated"],
	minor: ["differentiated"],
	belt: [],
};
