// The Body editor's sections for a planet, moon or minor body: physical values, surface and
// atmosphere (docs/design/astronomy.md#planets).
import type { BodyDerived } from "@lorebat/protocol";
import { GASES } from "@lorebat/engine/orbits";
import { h } from "../dom.js";
import { checkbox, field, listEditor, select, textInput } from "../form.js";
import { gasText, OTHER_GAS, type Draft, type GasText } from "./draft.js";
import type { FieldKit } from "./fields.js";
import { fractionToText, siToText } from "./quantity.js";

const GAS_OPTIONS: [string, string][] = [...Object.entries(GASES).map(([id, g]) => [id, `${g.label} (${id})`] as [string, string]), [OTHER_GAS, "Other…"]];

export function worldSections(d: Draft, kit: FieldKit, now: () => BodyDerived, render: () => void): HTMLElement[] {
	const day = kit.dayLengthMs;
	const physical = h(
		"section",
		null,
		h("h3", null, "Physical"),
		field("Mass", ...kit.qty(d.mass, "mass", "Mass")),
		field(
			"Give",
			kit.radio("radius", d.radiusGiven, [["radius", "Radius"], ["coreMassFraction", "Core mass fraction"]], (v) => {
				d.radiusGiven = v;
				const dv = now();
				if (v === "radius" && d.radius.text === "") d.radius.text = siToText(dv.radius, d.radius.unit, day);
				if (v === "coreMassFraction" && d.coreMassFraction.text === "") d.coreMassFraction.text = fractionToText(dv.planet?.coreMassFraction?.value ?? null, d.coreMassFraction.unit, 4);
				render();
			}),
		),
		d.radiusGiven === "radius"
			? field("Radius", ...kit.qty(d.radius, "length", "Radius", (v) => v.radius))
			: field("Core mass", ...kit.frac(d.coreMassFraction, "Core mass fraction", (v) => v.planet?.coreMassFraction?.value ?? null)),
		field("Albedo", ...kit.frac(d.albedo, "Bond albedo")),
		field("Appearance", textInput(d.appearance, (v) => {
			d.appearance = v;
			kit.changed();
		}, { "aria-label": "Appearance", placeholder: "Its colours, clouds, oceans, ice…" })),
		h("p", { class: "hint" }, "A rocky body's radius follows from its mass and the mass fraction of its iron core, and the other way round."),
	);

	const gasRow = (g: GasText): (Node | null)[] => [
		select(GAS_OPTIONS, g.gas, (v) => {
			g.gas = v;
			render();
		}, { "aria-label": "Gas" }),
		g.gas === OTHER_GAS ? textInput(g.name, (v) => {
			g.name = v;
			kit.changed();
		}, { "aria-label": "Gas name", placeholder: "Name", class: "as-gas-name" }) : null,
		...kit.frac(g.fraction, `${g.gas === OTHER_GAS ? g.name || "Gas" : (GASES[g.gas]?.label ?? g.gas)} share`),
		...(g.gas === OTHER_GAS ? kit.num(() => g.molarMass, (v) => (g.molarMass = v), "Molar mass", "g/mol") : []),
	];
	const atmosphereBox = h(
		"div",
		{ hidden: !d.hasAtmosphere },
		field("Pressure", ...kit.qty(d.pressure, "pressure", "Surface pressure")),
		listEditor({
			items: d.gases,
			row: (g) => gasRow(g),
			create: () => gasText(undefined),
			addLabel: "+ Gas",
			onChange: (items) => {
				d.gases = items;
				render();
			},
		}),
		h("p", { class: "hint" }, "Shares by volume; they should add up to 100 %."),
	);
	const surface = h(
		"section",
		null,
		h("h3", null, "Surface and atmosphere"),
		field(
			"Give",
			kit.radio("surface", d.surfaceGiven, [["surfaceTemperature", "Surface temperature"], ["greenhouse", "Greenhouse factor"]], (v) => {
				d.surfaceGiven = v;
				const p = now().planet;
				if (v === "surfaceTemperature" && d.surfaceTemperature.text === "") d.surfaceTemperature.text = siToText(p?.surfaceTemperature?.value ?? null, d.surfaceTemperature.unit, day, 4);
				if (v === "greenhouse" && d.greenhouse === "" && p?.greenhouse) d.greenhouse = String(Number(p.greenhouse.value.toPrecision(6)));
				render();
			}),
		),
		d.surfaceGiven === "surfaceTemperature"
			? field("Temperature", ...kit.qty(d.surfaceTemperature, "temperature", "Mean surface temperature", (v) => v.planet?.surfaceTemperature?.value ?? null))
			: field("Greenhouse", ...kit.num(() => d.greenhouse, (v) => (d.greenhouse = v), "Greenhouse factor", "× equilibrium temperature", (v) => v.planet?.greenhouse?.value ?? null)),
		field("Atmosphere", checkbox(d.hasAtmosphere, (v) => {
			d.hasAtmosphere = v;
			atmosphereBox.hidden = !v;
			kit.changed();
		})),
		atmosphereBox,
	);
	return [physical, surface];
}
