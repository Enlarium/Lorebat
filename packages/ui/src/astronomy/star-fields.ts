// The Body editor's sections for a star: physical values, composition, age and activity
// (docs/design/astronomy.md#stars). Empty fields show what the model or the other values give.
import { h } from "../dom.js";
import { field } from "../form.js";
import type { Draft } from "./draft.js";
import type { FieldKit } from "./fields.js";

export function starSections(d: Draft, kit: FieldKit): HTMLElement[] {
	return [
		h(
			"section",
			null,
			h("h3", null, "Physical"),
			field("Mass", ...kit.qty(d.mass, "mass", "Mass")),
			field("Radius", ...kit.qty(d.radius, "length", "Radius", (v) => v.star?.radius?.value ?? null)),
			field("Luminosity", ...kit.qty(d.luminosity, "luminosity", "Luminosity", (v) => v.star?.luminosity?.value ?? null)),
			field("Temperature", ...kit.qty(d.temperature, "temperature", "Effective temperature", (v) => v.star?.temperature?.value ?? null)),
			h("p", { class: "hint" }, "Give at most two of radius, luminosity and temperature: any two fix the third, and the main-sequence model of the mass fills what is left. Greyed values show what an empty field becomes."),
		),
		h(
			"section",
			null,
			h("h3", null, "Composition"),
			field("[Fe/H]", ...kit.num(() => d.metallicity, (v) => (d.metallicity = v), "Metallicity [Fe/H]", "dex", (v) => v.star?.composition?.metallicity.value ?? null, 4)),
			field("Hydrogen (X)", ...kit.frac(d.hydrogen, "Hydrogen (X)", (v) => v.star?.composition?.hydrogen.value ?? null)),
			field("Helium (Y)", ...kit.frac(d.helium, "Helium (Y)", (v) => v.star?.composition?.helium.value ?? null)),
			field("Metals (Z)", ...kit.frac(d.metals, "Metals (Z)", (v) => v.star?.composition?.metals.value ?? null)),
			h("p", { class: "hint" }, "Mass fractions, X + Y + Z = 1. Give any two of the four; with fewer, helium follows the galaxy's enrichment, and with none the star is solar."),
		),
		h(
			"section",
			null,
			h("h3", null, "Age and activity"),
			field("Age", ...kit.qty(d.age, "time", "Age")),
			field("Variance", ...kit.frac(d.luminosityVariance, "Luminosity variance"), h("span", { class: "hint" }, "±")),
			field("Activity cycle", ...kit.qty(d.activityCycle, "time", "Activity cycle")),
			field("Magnetic field", ...kit.qty(d.magneticField, "magneticField", "Magnetic field", (v) => v.star?.magneticField?.value ?? null)),
			field("UV luminosity", ...kit.qty(d.uvLuminosity, "luminosity", "UV luminosity", (v) => v.star?.uvLuminosity?.value ?? null)),
			field("X-ray luminosity", ...kit.qty(d.xrayLuminosity, "luminosity", "X-ray luminosity", (v) => v.star?.xrayLuminosity?.value ?? null)),
			field("Wind mass loss", ...kit.qty(d.massLossRate, "massRate", "Stellar wind mass-loss rate", (v) => v.star?.massLossRate?.value ?? null)),
			h("p", { class: "hint" }, "Field, X-rays and wind follow from the rotation of stars from 0.08 to 1.36 M☉; UV is a blackbody's. Type a value to override the model."),
		),
	];
}
