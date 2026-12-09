// A body's sheet, read-only: everything known about it, given or computed, laid out like a world
// sheet: each value with the unit it is best read in, a familiar one beside it, and where it comes
// from (docs/design/astronomy.md#display). Shown in the astronomy Body viewer, in both modes.
import type { BodyDerived, BodyDraft, BodyKind, BodyWarning, Decimal, Sourced } from "@lorebat/protocol";
import { PLANET_CLASS_LABELS } from "@lorebat/engine/orbits";
import { h } from "../dom.js";
import { formatSci, showValue, type Shown } from "./quantity.js";

export const KIND_LABELS: Record<BodyKind, string> = { system: "System", star: "Star", planet: "Planet", moon: "Moon", minor: "Minor body" };

type Row = [label: string, value: string | Node, note: string];

const SOLAR_DENSITY = 1408; // kg/m³: M☉ / (4/3 π R☉³)
const EARTH_DENSITY = 5513;
const SOURCE_NOTES: Record<Sourced["source"], string> = { given: "given", derived: "from the other values", model: "model" };

const pct = (x: number, digits = 6) => `${formatSci(x * 100, digits)} %`;
const deg = (x: number) => `${formatSci(x, 6)}°`;
const dec = (d: Decimal) => Number(`${d.m}e${d.e}`);

/** Every row of a body, given or computed, by section. `parentName` names what it orbits. */
export function derivedRows(given: BodyDraft, v: BodyDerived, dayMs: number, parentName: string | null = null): [string, Row[]][] {
	const sections: [string, Row[]][] = [];
	let rows: Row[] = [];
	const begin = (title: string) => {
		rows = [];
		sections.push([title, rows]);
	};
	const add = (label: string, value: number | null, dim: Shown, note: string) => {
		if (value !== null) rows.push([label, showValue(value, dim, dayMs), note]);
	};
	const sourced = (label: string, s: Sourced | null, dim: Shown, note: string) => {
		if (s) rows.push([label, showValue(s.value, dim, dayMs), s.source === "given" ? "given" : s.source === "model" ? `model: ${note}` : note]);
	};
	const kind: BodyKind = given.kind;

	if (kind === "system") {
		begin("System");
		if (given.aliases?.length) rows.push(["Also called", given.aliases.join(", "), "given"]);
		add("Total mass", v.totalMass || null, "mass", "Σ m");
		return sections.filter(([, r]) => r.length > 0);
	}

	const st = v.star;
	const pl = v.planet;
	begin(kind === "star" ? "Star" : "Body");
	rows.push(["Kind", KIND_LABELS[kind], "given"]);
	if (parentName !== null) rows.push([given.orbit ? "Orbits" : "Sits at the centre of", parentName, "given"]);
	if (given.aliases?.length) rows.push(["Also called", given.aliases.join(", "), "given"]);
	if (st) {
		if (st.spectralType) rows.push(["Type", st.spectralType, "class from temperature, luminosity class from gravity"]);
		if (st.colorName) rows.push(["Colour", h("span", null, st.color ? h("span", { class: "as-swatch", style: `background: ${st.color}` }) : null, st.colorName), "blackbody"]);
	}
	if (pl?.planetClass) rows.push(["Type", PLANET_CLASS_LABELS[pl.planetClass], "from mass and density"]);
	if (given.appearance) rows.push(["Appearance", given.appearance, ""]);
	if (v.mass > 0) add("Mass", v.mass, "mass", given.mass ? "given" : "");
	if (v.totalMass > v.mass) add("With satellites", v.totalMass, "mass", "m + Σ satellites");
	if (st) {
		sourced("Radius", st.radius, "radius", "R = M^0.8 below 1 M☉, M^0.57 above");
		sourced("Luminosity", st.luminosity, "luminosity", "L = 0.23 M^2.3, M⁴, 1.4 M^3.5 or 32 000 M");
		sourced("Temperature", st.temperature, "temperature", "L = 4π R² σ T⁴");
	} else if (pl) {
		sourced("Radius", pl.radius, "radius", "R = (1.07 − 0.21 CMF) M^(1/3.7)");
		if (pl.coreMassFraction) rows.push(["Core mass fraction", pct(pl.coreMassFraction.value), SOURCE_NOTES[pl.coreMassFraction.source]]);
	}
	if (v.density !== null) {
		const rel = st ? `${formatSci(v.density / SOLAR_DENSITY)} ρ☉` : `${formatSci(v.density / EARTH_DENSITY)} ρ⊕`;
		rows.push(["Density", `${showValue(v.density, "density", dayMs)} (${rel})`, "ρ = 3 m / 4π r³"]);
	}
	if (v.surfaceGravity !== null) rows.push(["Surface gravity", st ? `${showValue(v.surfaceGravity, "acceleration", dayMs)}, log g = ${formatSci(Math.log10(v.surfaceGravity * 100), 4)}` : showValue(v.surfaceGravity, "acceleration", dayMs), "g = G m / r²"]);
	add("Escape velocity", v.escapeVelocity, "speed", "v = √(2 G m / r)");
	if (given.albedo && pl) rows.push(["Albedo", pct(dec(given.albedo)), "given"]);

	if (st) {
		begin("Light and life");
		if (st.bolometricMagnitude !== null) rows.push(["Bolometric magnitude", formatSci(st.bolometricMagnitude, 4), "4.74 − 2.5 log₁₀ L"]);
		if (st.luminosityVariance !== null) rows.push(["Luminosity variance", `±${pct(st.luminosityVariance, 4)}`, "given"]);
		add("Activity cycle", st.activityCycle, "time", "given");
		add("Main-sequence lifetime", st.mainSequenceLifetime, "time", "10 Gyr × M / L");
		add("Age", st.age, "time", "given");
		if (st.remainingLifetime !== null) rows.push(["Remaining", st.remainingLifetime >= 0 ? showValue(st.remainingLifetime, "time", dayMs) : "past its main sequence", "lifetime − age"]);
		if (v.habitableZone) rows.push(["Habitable zone", `${showValue(v.habitableZone.inner, "length", dayMs)} to ${showValue(v.habitableZone.outer, "length", dayMs)}`, "√(L / 1.1) to √(L / 0.53) au"]);
		add("Frost line", st.frostLine, "length", "4.85 √L au");
		if (st.composition) {
			begin("Composition");
			const c = st.composition;
			const note = (s: Sourced) => SOURCE_NOTES[s.source];
			rows.push(["[Fe/H]", `${c.metallicity.value >= 0 ? "+" : ""}${formatSci(c.metallicity.value, 4)} dex`, note(c.metallicity)]);
			rows.push(["Hydrogen (X)", formatSci(c.hydrogen.value, 5), note(c.hydrogen)]);
			rows.push(["Helium (Y)", formatSci(c.helium.value, 5), note(c.helium)]);
			rows.push(["Metals (Z)", formatSci(c.metals.value, 5), note(c.metals)]);
		}
		begin("Activity");
		if (st.rossby !== null) rows.push(["Rossby number", formatSci(st.rossby, 4), "P_rot / τ_conv"]);
		sourced("Magnetic field", st.magneticField, "magneticField", "199 G Ro^−1.26, saturated near 2 kG");
		sourced("UV luminosity", st.uvLuminosity, "luminosity", "blackbody, 10 to 400 nm");
		sourced("X-ray luminosity", st.xrayLuminosity, "luminosity", "L_x / L = 10^−3.13 (Ro / 0.13)^−2.7");
		sourced("Wind mass loss", st.massLossRate, "massRate", "Ṁ☉ (R / R☉)² (F_x / F_x☉)^1.34");
	}

	if (given.orbit) {
		const o = given.orbit;
		begin("Orbit");
		add("Semi-major axis", v.semiMajorAxis, "length", o.semiMajorAxis ? "given" : "a = ∛(G(M + m) P² / 4π²)");
		if (v.eccentricity !== null) rows.push(["Eccentricity", formatSci(v.eccentricity, 6), o.eccentricity ? "given" : o.angularMomentum ? "e = √(1 − L² / m² G(M + m) a)" : "default: circular"]);
		add(kind === "moon" ? "Periapsis" : "Perihelion", v.periapsis, "length", "a (1 − e)");
		add(kind === "moon" ? "Apoapsis" : "Aphelion", v.apoapsis, "length", "a (1 + e)");
		add("Period", v.period, "time", o.period ? "given" : "P = 2π √(a³ / G(M + m))");
		rows.push(["Inclination", deg(o.inclination ? dec(o.inclination) : 0), o.inclination ? "given" : "default"]);
		rows.push(["Ascending node", deg(o.ascendingNode ? dec(o.ascendingNode) : 0), o.ascendingNode ? "given" : "default"]);
		rows.push(["Argument of periapsis", deg(o.periapsisArgument ? dec(o.periapsisArgument) : 0), o.periapsisArgument ? "given" : "default"]);
		rows.push(["Mean anomaly", deg(o.meanAnomaly ? dec(o.meanAnomaly) : 0), o.meanAnomaly ? "given" : "default"]);
		rows.push(["On day", String(o.epochDay ?? 0), o.epochDay !== undefined ? "given, the epoch of the anomaly" : "default"]);
		add("Orbital momentum", v.orbitalMomentum, "angularMomentum", o.angularMomentum ? "given" : "L = m √(G(M + m) a (1 − e²))");
		add("Month seen from parent", kind === "moon" ? v.synodicPeriod : null, "time", "1 / S = 1 / P − 1 / P_parent");
		add("Hill radius", v.hillRadius, "length", "a (1 − e) ∛(m / 3M)");
		add("Roche limit", v.rocheLimit, "length", "R (2 ρ_M / ρ_m)^⅓");
	}

	if (given.spin) {
		begin("Rotation");
		const s = given.spin;
		rows.push(["Axial tilt", deg(s.axialTilt ? dec(s.axialTilt) : 0), s.axialTilt ? "given" : "default"]);
		if (s.tiltDirection) rows.push(["Tilt direction", `${deg(dec(s.tiltDirection))} from periapsis`, "given: true anomaly at the northern summer solstice"]);
		if (s.primeMeridian) rows.push(["Prime meridian", deg(dec(s.primeMeridian)), "given: angle from the equinox at the epoch"]);
		rows.push(["Direction", s.retrograde ? "Retrograde" : "Prograde", "given"]);
		add("Sidereal day", v.rotationPeriod, "time", given.spin.solarDay ? "1 / T_sid = 1 / T_sol ± 1 / P" : given.spin.angularMomentum ? "T = 2π k m r² / L" : "given");
		add("Solar day", v.solarDay, "time", given.spin.solarDay ? "given" : "1 / T = 1 / T_sid ∓ 1 / P");
		add("Spin momentum", v.spinMomentum, "angularMomentum", s.angularMomentum ? "given" : "L = k m r² ω");
		rows.push(["Inertia factor", formatSci(s.inertiaFactor ? dec(s.inertiaFactor) : 0.4, 4), s.inertiaFactor ? "given: I / m r²" : "default: I / m r²"]);
		if (pl?.tropics != null && pl.polarCircles !== null) {
			rows.push(["Tropics", `${deg(pl.tropics)} N/S`, "the tilt"]);
			rows.push(["Polar circles", `${deg(pl.polarCircles)} N/S`, "90° − the tilt"]);
		}
	}

	if (pl) {
		begin("Climate");
		add("Insolation", v.insolation, "flux", "S = L / 4π d²");
		if (v.insolationEarth !== null) rows.push(["Relative to Earth", `${formatSci(v.insolationEarth, 4)} ×`, "S / S⊕"]);
		add("Equilibrium temperature", v.equilibriumTemperature, "climate", "T = (L (1 − A) / 16π σ d²)^¼");
		if (pl.greenhouse) rows.push(["Greenhouse factor", formatSci(pl.greenhouse.value, 6), pl.greenhouse.source === "given" ? "given" : "T_surface / T_eq"]);
		sourced("Surface temperature", pl.surfaceTemperature, "climate", "");
		if (pl.surfaceTemperature?.source === "derived") rows[rows.length - 1]![2] = "G × T_eq";
		const a = pl.atmosphere;
		if (a) {
			begin("Atmosphere");
			add("Surface pressure", a.pressure, "pressure", "given");
			for (const g of a.gases) rows.push([g.label, `${pct(g.fraction)}, ${showValue(g.partialPressure, "pressure", dayMs)}`, "share, partial pressure"]);
			if (a.gases.length > 0 && Math.abs(a.total - 1) > 1e-4) rows.push(["Total", pct(a.total), "should be 100 %"]);
			if (a.meanMolarMass !== null) rows.push(["Mean molar mass", `${formatSci(a.meanMolarMass * 1000, 5)} g/mol`, "Σ x M"]);
			if (a.density !== null) rows.push(["Surface density", `${formatSci(a.density)} kg/m³`, "ρ = P M̄ / R T"]);
			add("Scale height", a.scaleHeight, "length", "H = R T / M̄ g");
		}
		if (pl.moons.length > 0) {
			begin(`Moons: ${pl.moons.length}`);
			for (const m of pl.moons) rows.push([m.name, m.major ? "Major" : "Minor", m.major ? "round: ≥ 10²⁰ kg or ≥ 200 km" : ""]);
		}
	}
	return sections.filter(([, r]) => r.length > 0);
}

export interface SheetInput {
	given: BodyDraft;
	derived: BodyDerived;
	warnings: BodyWarning[];
	dayMs: number;
	parentName: string | null;
	/** The values are the Body editor's unsaved draft. */
	pending: boolean;
}

/** A body's whole sheet: its name, warnings, then every value by section. */
export function bodySheet(s: SheetInput): HTMLElement {
	const sections = derivedRows(s.given, s.derived, s.dayMs, s.parentName);
	return h(
		"section",
		{ class: "as-sheet" },
		h("h2", null, `${KIND_LABELS[s.given.kind]}: ${s.given.name}`),
		s.pending ? h("p", { class: "hint as-pending" }, "Showing the unsaved changes in the Body editor.") : null,
		s.warnings.length > 0 ? h("ul", { class: "as-warnings" }, s.warnings.map((w) => h("li", null, w.message))) : null,
		sections.length === 0
			? h("p", { class: "hint" }, "Nothing is known about it yet.")
			: h(
					"table",
					{ class: "as-derived" },
					sections.map(([title, rows]) =>
						h("tbody", null, h("tr", { class: "as-group" }, h("th", { colspan: 3 }, title)), rows.map(([l, value, f]) => h("tr", null, h("th", null, l), h("td", null, value), h("td", { class: "hint" }, f)))),
					),
				),
	);
}
