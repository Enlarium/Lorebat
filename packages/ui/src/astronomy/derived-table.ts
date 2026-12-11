// A body's sheet, read-only: everything known about it, pinned, default or solved, laid out as the
// spec's body card (docs/design/astronomy.md#display). Each name opens its help; each value says
// where it comes from, and a pinned value far from its model is flagged. Shown in the astronomy
// Body viewer, in both modes.
import type { BodyDerived, BodyDraft, BodyWarning, Severity, Value, ValueId } from "@lorebat/protocol";
import { COMPOSITION_LABELS, LIFE_STAGE_LABELS, PINNED_TOLERANCE, TRAIT_LABELS, typeLabel } from "@lorebat/engine/orbits";
import { h } from "../dom.js";
import { pinIcon, warningIcon } from "../icons.js";
import { helpLabel } from "./field-help.js";
import { formatCounter } from "@lorebat/engine/calendar";
import { formatSci, showValue, type Shown } from "./quantity.js";

type Row = [label: Node, value: string | Node, state: Node | null];

const pct = (x: number, digits = 5) => `${formatSci(x * 100, digits)} %`;
const deg = (x: number) => `${formatSci(x, 6)}°`;
const plain = (x: number) => formatSci(x, 5);

/** How each value reads. */
const SHOWN: Partial<Record<ValueId, Shown | "percent" | "degrees" | "plain" | "dex">> = {
	mass: "mass", totalMass: "mass", coreMass: "mass",
	radius: "radius", equatorialRadius: "radius", polarRadius: "radius",
	density: "density", surfaceGravity: "acceleration", escapeVelocity: "speed", equatorialVelocity: "speed",
	flattening: "plain", inertiaFactor: "plain", spinMomentum: "angularMomentum", orbitalMomentum: "angularMomentum",
	luminosity: "luminosity", internalHeat: "luminosity", temperature: "temperature", internalTemperature: "temperature",
	bolometricMagnitude: "plain", mainSequenceLifetime: "time", age: "time", coolingAge: "time",
	habitableZoneInner: "length", habitableZoneOuter: "length", frostLine: "length",
	metallicity: "dex", hydrogen: "plain", helium: "plain", metals: "plain", variability: "percent",
	activityPeriod: "time", activityAmplitude: "percent",
	eventHorizon: "length", photonSphere: "length", isco: "length", blackHoleSpin: "plain",
	accretionRate: "massRate", accretionEfficiency: "percent", magneticField: "magneticField",
	coreMassFraction: "percent", waterFraction: "percent", albedo: "plain", pressure: "pressure",
	meanMolarMass: "plain", airDensity: "plain", scaleHeight: "length", exobaseTemperature: "temperature",
	opticalDepth: "plain", surfaceTemperature: "climate", greenhouseWarming: "plain", greenhouseFactor: "plain",
	boilingPoint: "climate", oceanCoverage: "percent", tidalResponse: "plain", tidalHeating: "luminosity", tidalFlux: "flux",
	axisA: "length", axisB: "length", axisC: "length", volume: "plain", spinLimit: "time", activityDistance: "length",
	semiMajorAxis: "length", period: "time", eccentricity: "plain", periapsis: "length", apoapsis: "length",
	inclination: "degrees", ascendingNode: "degrees", periapsisArgument: "degrees", meanAnomaly: "degrees",
	synodicPeriod: "time", hillRadius: "length", rocheLimit: "length", barycenterOffset: "length", stableSatelliteLimit: "length",
	flux: "flux", fluxEarth: "plain", equilibriumTemperature: "climate", decayRate: "speed",
	rotationPeriod: "time", solarDay: "time", axialTilt: "degrees", tropics: "degrees", polarCircles: "degrees", synchronousOrbit: "length",
	innerRadius: "length", outerRadius: "length", thickness: "length", surfaceDensity: "plain", innerPeriod: "time", outerPeriod: "time",
};

const UNIT_SUFFIX: Partial<Record<ValueId, string>> = {
	meanMolarMass: " g/mol",
	airDensity: " kg/m³",
	volume: " m³",
	surfaceDensity: " kg/m²",
	greenhouseWarming: " K",
	fluxEarth: " × Earth",
};

/** A value as read. */
export function showOf(id: ValueId, v: number): string {
	const how = SHOWN[id] ?? "plain";
	if (id === "meanMolarMass") return `${formatSci(v * 1000, 5)} g/mol`;
	if (id === "decayRate") return `${formatSci(Math.abs(v) * 3.15576e10, 4)} m per thousand years ${v < 0 ? "inward" : "outward"}`;
	switch (how) {
		case "percent":
			return pct(v);
		case "degrees":
			return deg(v);
		case "dex":
			return `${v >= 0 ? "+" : ""}${formatSci(v, 4)} dex`;
		case "plain":
			return `${plain(v)}${UNIT_SUFFIX[id] ?? ""}`;
		default:
			return showValue(v, how);
	}
}

/** Where a value comes from, with a flag when a stored value strays from its model. */
function badge(v: Value): Node {
	if (v.state === "derived") return h("span", { class: "as-state as-state-derived", title: "Solved from the other values" }, "solved");
	const off = v.model !== undefined && v.model > 0 ? v.value / v.model - 1 : 0;
	const far = Math.abs(off) > PINNED_TOLERANCE;
	return h(
		"span",
		{ class: `as-state as-state-${v.state}`, title: v.state === "pinned" ? "Pinned: holds still while other values change" : "A default: holds still until a pin needs it to give way" },
		v.state === "pinned" ? [pinIcon(), " pinned"] : "default",
		far ? h("span", { class: "as-far", title: `${Math.round(Math.abs(off) * 100)} % ${off > 0 ? "above" : "below"} what the model gives` }, " ", warningIcon()) : null,
	);
}

/** Every row of a body, by section. `parentName` names what it orbits. */
export function derivedRows(given: BodyDraft, v: BodyDerived, parentName: string | null = null): [string, Row[]][] {
	const sections: [string, Row[]][] = [];
	let rows: Row[] = [];
	const begin = (title: string) => {
		rows = [];
		sections.push([title, rows]);
	};
	const add = (...ids: ValueId[]) => {
		for (const id of ids) {
			const x = v.values[id];
			if (!x) continue;
			let label: string | undefined;
			if (id === "periapsis") label = v.apsides[0];
			if (id === "apoapsis") label = v.apsides[1];
			rows.push([helpLabel(id, label), showOf(id, x.value), badge(x)]);
		}
	};
	const info = (id: string, value: string | Node, label?: string) => rows.push([helpLabel(id, label), value, null]);

	begin("Body");
	info("class", typeLabel(given.class, given.subtype), "Type");
	if (parentName !== null) info("parent", parentName);
	else info("parent", "Nothing: the centre of its system", "Orbits");
	if (given.aliases?.length) info("name", given.aliases.join(", "), "Also called");
	if (v.compositionLabel) info("compositionLabel", COMPOSITION_LABELS[v.compositionLabel]);
	if (v.spectralType) info("bulk.spectralType", v.spectralType);
	if (v.color) info("color", h("span", null, h("span", { class: "as-swatch", style: `background: ${v.color}` }), v.color));
	if (v.lifeStage) info("lifeStage", LIFE_STAGE_LABELS[v.lifeStage] + (v.remnantFate ? `: it would now be a ${typeLabel("remnant", v.remnantFate).toLowerCase()}` : ""));
	if (given.origin && given.origin !== "native") info("origin", given.origin[0]!.toUpperCase() + given.origin.slice(1));
	if (v.traits.length > 0) info("traits", v.traits.map((t) => TRAIT_LABELS[t]).join(", "));
	if (given.notes) info("notes", given.notes);
	if (given.appearance) info("appearance", given.appearance);
	if (given.features) info("features", given.features);

	if (given.class === "belt") {
		begin("Belt");
		add("innerRadius", "outerRadius", "thickness", "inclination", "mass", "surfaceDensity", "innerPeriod", "outerPeriod", "rocheLimit");
		if (v.resonances.length > 0) info("resonances", v.resonances.map((r) => `${r.p}:${r.q} at ${showValue(r.distance, "length")}`).join("; "));
		return sections.filter(([, r]) => r.length > 0);
	}

	begin("Bulk");
	add("mass", "totalMass", "radius", "equatorialRadius", "polarRadius", "flattening", "axisA", "axisB", "axisC", "volume", "density", "surfaceGravity", "escapeVelocity", "equatorialVelocity", "coreMassFraction", "waterFraction", "inertiaFactor", "spinMomentum");

	begin("Light");
	add("luminosity", "bolometricMagnitude", "temperature", "internalHeat", "internalTemperature", "mainSequenceLifetime", "age", "coolingAge", "habitableZoneInner", "habitableZoneOuter", "frostLine", "metallicity", "hydrogen", "helium", "metals", "variability", "activityPeriod", "activityAmplitude", "eventHorizon", "photonSphere", "isco", "blackHoleSpin", "accretionRate", "accretionEfficiency");

	begin("Orbit");
	add("semiMajorAxis", "period", "eccentricity", "periapsis", "apoapsis", "inclination", "ascendingNode", "periapsisArgument", "meanAnomaly");
	if (given.orbit) info("orbit.epoch", formatCounter(given.orbit.epoch ?? 0));
	add("synodicPeriod", "orbitalMomentum", "flux", "fluxEarth", "equilibriumTemperature", "hillRadius", "rocheLimit", "barycenterOffset", "stableSatelliteLimit", "decayRate");

	begin("Rotation");
	if (given.spin?.mode && given.spin.mode !== "free") info("spin.mode", given.spin.mode === "locked" ? "Tidally locked" : `${given.spin.resonance?.p ?? 1}:${given.spin.resonance?.q ?? 1} resonance`);
	add("rotationPeriod", "solarDay", "axialTilt", "tropics", "polarCircles", "synchronousOrbit", "spinLimit");

	begin("Surface and atmosphere");
	add("albedo", "opticalDepth", "surfaceTemperature", "greenhouseWarming", "greenhouseFactor", "pressure", "airDensity", "scaleHeight", "meanMolarMass", "exobaseTemperature", "boilingPoint");
	if (v.liquidWater !== null) info("compositionLabel", v.liquidWater ? "Possible" : "Not possible", "Liquid water");
	add("oceanCoverage", "activityDistance");
	for (const g of v.gases) {
		rows.push([
			h("span", { class: "field-label" }, g.label),
			`${pct(g.fraction)}${g.partialPressure !== null && g.partialPressure > 0 ? `, ${showValue(g.partialPressure, "pressure")}` : ""}${g.retained === false ? " — escapes" : ""}`,
			null,
		]);
	}
	if (v.gases.length > 0 && Math.abs(v.gasTotal - 1) > 1e-4) info("atmosphere.gases", `${pct(v.gasTotal)}, should be 100 %`, "Total");

	begin("Interior");
	add("tidalResponse", "tidalHeating", "tidalFlux", "magneticField", "coreMass");
	return sections.filter(([, r]) => r.length > 0);
}

export interface SheetInput {
	given: BodyDraft;
	derived: BodyDerived;
	warnings: BodyWarning[];
	parentName: string | null;
	/** The values are the Body editor's unsaved draft. */
	pending: boolean;
}

const SEVERITY_LABEL: Record<Severity, string> = { error: "Error", warning: "Warning", hint: "Hint" };
const ORDER: Record<Severity, number> = { error: 0, warning: 1, hint: 2 };

/** A body's warnings, errors first; none of them blocks saving. */
export function warningList(warnings: readonly BodyWarning[]): HTMLElement | null {
	if (warnings.length === 0) return null;
	const sorted = [...warnings].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
	return h("ul", { class: "as-warnings" }, sorted.map((w) => h("li", { class: `as-${w.severity}` }, h("strong", null, `${SEVERITY_LABEL[w.severity]}: `), w.message)));
}

/** A body's whole sheet: its name, warnings, then every value by section. */
export function bodySheet(s: SheetInput): HTMLElement {
	const sections = derivedRows(s.given, s.derived, s.parentName);
	return h(
		"section",
		{ class: "as-sheet" },
		h("h2", null, `${typeLabel(s.given.class, s.given.subtype)}: ${s.given.name}`),
		s.pending ? h("p", { class: "hint as-pending" }, "Showing the unsaved changes in the Body editor.") : null,
		warningList(s.warnings),
		h(
			"table",
			{ class: "as-derived" },
			sections.map(([title, rows]) =>
				h("tbody", null, h("tr", { class: "as-group" }, h("th", { colspan: 3 }, title)), rows.map(([l, value, state]) => h("tr", null, h("th", null, l), h("td", null, value), h("td", { class: "hint" }, state)))),
			),
		),
	);
}
