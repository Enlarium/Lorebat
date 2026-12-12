// The Body editor's sections, by the components of the body's class (docs/astronomy/view.md):
// core and bulk, light, orbit, rotation, surface and atmosphere, interior, belt, notes and traits.
import type { BeltComposition, MinorMaterial, RotationMode, TraitsDraft } from "@lorebat/protocol";
import { CLASS_FIELDS, CLASS_TRAITS, GASES, TRAIT_LABELS } from "@lorebat/engine/orbits";
import { h } from "../dom.js";
import { pinIcon } from "../icons.js";
import { checkbox, field, listEditor, select, textInput } from "../ui/form.js";
import { gasText, groupFields, OTHER_GAS, type Draft, type GasText } from "./draft.js";
import { helpLabel } from "./field-help.js";
import type { FieldKit } from "./fields.js";
import { convertFraction, parseFraction, showValue } from "./quantity.js";

const GAS_OPTIONS: [string, string][] = [...Object.entries(GASES).map(([id, g]) => [id, `${g.label} (${id})`] as [string, string]), [OTHER_GAS, "Other…"]];
const MATERIALS: [MinorMaterial | "", string][] = [["", "By subtype"], ["comet", "Comet"], ["carbonaceous", "Carbonaceous"], ["stony", "Stony"], ["metallic", "Metallic"]];
const COMPOSITIONS: [BeltComposition, string][] = [["ice", "Ice"], ["carbonaceous", "Carbonaceous"], ["rock", "Rock"], ["metal", "Metal"], ["mixed", "Mixed"]];
const MODES: [RotationMode, string][] = [["free", "Free"], ["locked", "Tidally locked"], ["resonant", "Spin–orbit resonance"]];

const section = (title: string, ...rows: (Node | null | false)[]): HTMLElement | null => {
	const kept = rows.filter((r): r is Node => !!r);
	return kept.length > 0 ? h("section", null, h("h3", null, title), kept) : null;
};

/** Every section of the class but its identity, which the panel draws. */
export function classSections(d: Draft, kit: FieldKit): (HTMLElement | null)[] {
	const allowed = new Set<string>(CLASS_FIELDS[d.class]);
	const has = (k: string) => allowed.has(k);
	const central = d.parent === null;
	const sub = d.subtype;
	const row = (path: string, label?: string) => kit.row(path, label);
	const text = (label: string, get: () => string, set: (v: string) => void, help: string, placeholder = "") =>
		field(helpLabel(help, label), textInput(get(), (v) => {
			set(v);
			kit.changed();
		}, { "aria-label": label, placeholder }));

	const bulk = section(
		d.class === "belt" ? "Belt" : "Core and bulk",
		central ? row("age") : null,
		...(has("bulk") ? groupFields(d, "bulk").map((f) => row(f.path)) : []),
		has("material")
			? field(helpLabel("material"), select(MATERIALS, d.material, (v) => {
					d.material = v;
					kit.changed();
				}))
			: null,
		...(has("axes") ? ["axes.a", "axes.b", "axes.c"].map((p) => row(p)) : []),
		...(d.class === "belt"
			? [
					row("belt.innerRadius"),
					row("belt.outerRadius"),
					row("belt.mass"),
					field(helpLabel("belt.composition"), select(COMPOSITIONS, d.beltComposition, (v) => {
						d.beltComposition = v;
						kit.changed();
					})),
					row("belt.thickness"),
					row("belt.inclination"),
				]
			: []),
		has("bulk") ? h("p", { class: "hint" }, "Pin any of these and the rest are solved; typing pins. Once pins fix a value it is locked until you click a ", pinIcon(), " to unpin one.") : null,
	);

	const light = section(
		"Light",
		has("metallicity") ? row("metallicity") : null,
		has("variability") ? row("variability") : null,
		has("activityCycle") ? row("activityCycle.period") : null,
		has("activityCycle") ? row("activityCycle.amplitude") : null,
		has("coolingAge") && sub === "whiteDwarf" ? row("coolingAge") : null,
		has("blackHoleSpin") && sub === "blackHole" ? row("blackHoleSpin") : null,
		has("accretion") && sub !== "whiteDwarf" ? row("accretion.rate") : null,
		has("accretion") && sub !== "whiteDwarf" ? row("accretion.efficiency") : null,
	);

	const orbit =
		!central && has("orbit")
			? section(
					"Orbit",
					...groupFields(d, "orbit").map((f) => row(f.path)),
					row("orbit.inclination"),
					row("orbit.ascendingNode"),
					row("orbit.periapsisArgument"),
					row("orbit.meanAnomaly"),
					text("Epoch", () => d.epoch, (v) => (d.epoch = v), "orbit.epoch", "t = 0 d 00:00:00"),
				)
			: null;

	const spinBox = h(
		"div",
		{ hidden: !d.rotates },
		field(helpLabel("spin.mode"), select(MODES, d.mode, (v) => {
			d.mode = v;
			kit.render();
		})),
		d.mode === "resonant"
			? field(
					helpLabel("spin.resonance"),
					textInput(d.resonance.p, (v) => {
						d.resonance.p = v;
						kit.changed();
					}, { class: "int", "aria-label": "Rotations, p" }),
					h("span", { class: "hint" }, "rotations per"),
					textInput(d.resonance.q, (v) => {
						d.resonance.q = v;
						kit.changed();
					}, { class: "int", "aria-label": "Orbits, q" }),
					h("span", { class: "hint" }, "orbits"),
				)
			: null,
		...(d.mode === "free" ? groupFields(d, "spin").map((f) => row(f.path)) : []),
		d.mode === "free" ? slowBranchRow(d, kit) : null,
		central ? null : row("spin.axialTilt"),
		central ? null : row("spin.tiltDirection"),
		row("spin.primeMeridian"),
	);
	const spin = has("spin")
		? section(
				"Rotation",
				field("Rotates", checkbox(d.rotates, (v) => {
					d.rotates = v;
					spinBox.hidden = !v;
					kit.changed();
				})),
				spinBox,
			)
		: null;

	const gasRow = (g: GasText): (Node | null)[] => [
		select(GAS_OPTIONS, g.gas, (v) => {
			g.gas = v;
			kit.render();
		}, { "aria-label": "Gas" }),
		g.gas === OTHER_GAS
			? textInput(g.name, (v) => {
					g.name = v;
					kit.changed();
				}, { "aria-label": "Gas name", placeholder: "Name", class: "as-gas-name" })
			: null,
		textInput(g.fraction.text, (v) => {
			g.fraction.text = v;
			kit.changed();
		}, { class: "as-num", "aria-label": `${g.gas === OTHER_GAS ? g.name || "Gas" : (GASES[g.gas]?.label ?? g.gas)} share` }),
		select([["percent", "%"], ["fraction", "fraction"]] as const, g.fraction.unit, (u) => {
			g.fraction.text = convertFraction(g.fraction, u);
			g.fraction.unit = u;
			kit.render();
		}, { "aria-label": "Share as" }),
		g.gas === OTHER_GAS
			? textInput(g.molarMass, (v) => {
					g.molarMass = v;
					kit.changed();
				}, { class: "as-num", "aria-label": "Molar mass", placeholder: "g/mol" })
			: null,
	];
	const atmosphereBox = h(
		"div",
		{ hidden: !d.hasAtmosphere },
		d.class === "terrestrial" ? row("atmosphere.pressure") : null,
		d.class === "terrestrial" ? row("atmosphere.exobaseTemperature") : null,
		field(helpLabel("atmosphere.gases"), listEditor({
			items: d.gases,
			row: (g) => gasRow(g),
			create: () => gasText(undefined),
			addLabel: "Gas",
			onChange: (items) => {
				d.gases = items;
				kit.render();
			},
		})),
		d.gases.length > 0 && !d.gases.every((g) => parseFraction(g.fraction, "").ok) ? h("p", { class: "hint" }, "Each share is a number.") : null,
	);
	const surface = section(
		d.class === "terrestrial" ? "Surface and climate" : "Atmosphere",
		has("albedo") ? row("albedo") : null,
		...(has("climate") ? groupFields(d, "climate").map((f) => row(f.path)) : []),
		has("oceanCoverage") ? row("oceanCoverage") : null,
		has("atmosphere")
			? field("Atmosphere", checkbox(d.hasAtmosphere, (v) => {
					d.hasAtmosphere = v;
					atmosphereBox.hidden = !v;
					kit.changed();
				}), h("span", { class: "hint" }, d.class === "giant" ? "its gases; giants have no surface pressure" : "airless without one"))
			: null,
		has("atmosphere") ? atmosphereBox : null,
	);

	const interior = section(
		"Interior",
		has("inertiaFactor") ? row("inertiaFactor") : null,
		has("tidalResponse") ? row("tidalResponse") : null,
		has("magneticField") && (d.class !== "remnant" || sub === "neutronStar") ? row("magneticField") : null,
		has("internalHeat") ? row("internalHeat") : null,
		has("coreMass") ? row("coreMass") : null,
	);

	const notes = section(
		"Notes",
		text("Composition", () => d.notes, (v) => (d.notes = v), "notes", "What it is made of"),
		text("Appearance", () => d.appearance, (v) => (d.appearance = v), "appearance", "Its colours, clouds, oceans, ice…"),
		has("features") ? text("Features", () => d.features, (v) => (d.features = v), "features", "Bands, storms…") : null,
	);

	const traitChoice = (t: keyof TraitsDraft) =>
		field(
			helpLabel(`traits.${t}`, TRAIT_LABELS[t]),
			select(
				[["auto", t === "flareStar" || t === "differentiated" ? "Auto" : "No"], ["yes", "Yes"], ...(t === "flareStar" || t === "differentiated" ? ([["no", "No"]] as [string, string][]) : [])] as [string, string][],
				d.traits[t] === undefined ? "auto" : d.traits[t] ? "yes" : "no",
				(v) => {
					if (v === "auto") delete d.traits[t];
					else d.traits[t] = v === "yes";
					kit.changed();
				},
			),
		);
	const traits = section("Traits", ...CLASS_TRAITS[d.class].map(traitChoice));

	return [bulk, light, orbit, spin, surface, interior, notes, traits];
}

/** The choice between two rotation periods, shown only while the typed solar day allows both. */
function slowBranchRow(d: Draft, kit: FieldKit): HTMLElement {
	const fast = h("option", { value: "fast", selected: !d.slowBranch });
	const slow = h("option", { value: "slow", selected: d.slowBranch });
	const el = h("select", { "aria-label": "Rotation period that gives this solar day" }, fast, slow);
	el.addEventListener("change", () => {
		d.slowBranch = el.value === "slow";
		kit.changed();
	});
	const row = field(helpLabel("spin.slowBranch"), el);
	row.hidden = true;
	kit.onRefresh((v) => {
		const c = v.rotationChoices;
		row.hidden = c === null;
		if (!c) return;
		fast.textContent = `Faster than it orbits: ${showValue(c.fast, "time")}`;
		slow.textContent = `Slower than it orbits: ${showValue(c.slow, "time")}`;
	});
	return row;
}
