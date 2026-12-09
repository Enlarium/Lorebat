// The Body editor's draft: what the user has typed, and how it becomes a body
// (docs/design/astronomy.md#display). Pure, so it is tested without a DOM.
//
// Of each pair (distance or year, eccentricity or orbital angular momentum, rotation period, solar
// day or spin angular momentum, radius or core mass fraction, surface temperature or greenhouse)
// the user picks which to give. A star gives at most two of radius, luminosity and temperature, and
// of [Fe/H], X, Y and Z. Fields of sections the kind doesn't show are left out.
import type { BodyDraft, BodyInfo, BodyKind, Decimal, GasShare, OrbitDraft, SpinDraft, Uuid } from "@lorebat/protocol";
import { GASES } from "@lorebat/engine/orbits";
import { formatDecimal, fractionText, parseDecimalField, parseFraction, parseQuantity, quantityText, type FractionText, type QuantityText } from "./quantity.js";

export type SizeGiven = "semiMajorAxis" | "period";
export type ShapeGiven = "eccentricity" | "angularMomentum";
export type SpinGiven = "period" | "solarDay" | "angularMomentum";
export type RadiusGiven = "radius" | "coreMassFraction";
export type SurfaceGiven = "surfaceTemperature" | "greenhouse";

/** A gas row: a known id, or "other" with a name and a molar mass. */
export interface GasText {
	gas: string;
	name: string;
	fraction: FractionText;
	molarMass: string;
}

export const OTHER_GAS = "other";

/** What the user has typed. */
export interface Draft {
	name: string;
	kind: BodyKind;
	parent: Uuid | null;
	mass: QuantityText;
	radius: QuantityText;
	luminosity: QuantityText;
	temperature: QuantityText;
	albedo: FractionText;
	// Stars.
	metallicity: string;
	hydrogen: FractionText;
	helium: FractionText;
	metals: FractionText;
	age: QuantityText;
	luminosityVariance: FractionText;
	activityCycle: QuantityText;
	magneticField: QuantityText;
	uvLuminosity: QuantityText;
	xrayLuminosity: QuantityText;
	massLossRate: QuantityText;
	// Planets, moons and minor bodies.
	radiusGiven: RadiusGiven;
	coreMassFraction: FractionText;
	appearance: string;
	surfaceGiven: SurfaceGiven;
	surfaceTemperature: QuantityText;
	greenhouse: string;
	hasAtmosphere: boolean;
	pressure: QuantityText;
	gases: GasText[];
	// Orbit.
	orbits: boolean;
	size: SizeGiven;
	semiMajorAxis: QuantityText;
	period: QuantityText;
	shape: ShapeGiven;
	eccentricity: string;
	orbitMomentum: QuantityText;
	inclination: string;
	ascendingNode: string;
	periapsisArgument: string;
	meanAnomaly: string;
	epochDay: string;
	// Rotation.
	rotates: boolean;
	spinGiven: SpinGiven;
	spinPeriod: QuantityText;
	spinSolarDay: QuantityText;
	spinMomentum: QuantityText;
	retrograde: boolean;
	axialTilt: string;
	tiltDirection: string;
	primeMeridian: string;
	inertiaFactor: string;
}

const dec = (d: Decimal | undefined) => (d ? formatDecimal(d) : "");

export const isWorld = (kind: BodyKind) => kind === "planet" || kind === "moon" || kind === "minor";

export function gasText(g: GasShare | undefined): GasText {
	if (!g) return { gas: "N2", name: "", fraction: { text: "", unit: "percent" }, molarMass: "" };
	const known = Object.hasOwn(GASES, g.gas);
	return { gas: known ? g.gas : OTHER_GAS, name: known ? "" : g.gas, fraction: fractionText(g.fraction), molarMass: dec(g.molarMass) };
}

export function draftOf(b: BodyInfo): Draft {
	const g = b.given;
	const o = g.orbit;
	const s = g.spin;
	const star = g.kind === "star";
	return {
		name: g.name,
		kind: g.kind,
		parent: g.parent,
		mass: quantityText(g.mass, star ? "solarMass" : "earthMass"),
		radius: quantityText(g.radius, star ? "solarRadius" : "km"),
		luminosity: quantityText(g.luminosity, "solarLuminosity"),
		temperature: quantityText(g.temperature, "K"),
		albedo: fractionText(g.albedo),
		metallicity: dec(g.composition?.metallicity),
		hydrogen: fractionText(g.composition?.hydrogen, "fraction"),
		helium: fractionText(g.composition?.helium, "fraction"),
		metals: fractionText(g.composition?.metals, "fraction"),
		age: quantityText(g.age, "gigayear"),
		luminosityVariance: fractionText(g.luminosityVariance),
		activityCycle: quantityText(g.activityCycle, "julianYear"),
		magneticField: quantityText(g.magneticField, "gauss"),
		uvLuminosity: quantityText(g.uvLuminosity, "W"),
		xrayLuminosity: quantityText(g.xrayLuminosity, "W"),
		massLossRate: quantityText(g.massLossRate, "kgPerS"),
		radiusGiven: g.coreMassFraction && !g.radius ? "coreMassFraction" : "radius",
		coreMassFraction: fractionText(g.coreMassFraction),
		appearance: g.appearance ?? "",
		surfaceGiven: g.greenhouse && !g.surfaceTemperature ? "greenhouse" : "surfaceTemperature",
		surfaceTemperature: quantityText(g.surfaceTemperature, "celsius"),
		greenhouse: dec(g.greenhouse),
		hasAtmosphere: g.atmosphere !== undefined,
		pressure: quantityText(g.atmosphere?.pressure, "kPa"),
		gases: (g.atmosphere?.gases ?? []).map(gasText),
		orbits: o !== undefined,
		size: o?.period ? "period" : "semiMajorAxis",
		semiMajorAxis: quantityText(o?.semiMajorAxis, g.kind === "moon" ? "km" : "au"),
		period: quantityText(o?.period, "localDay"),
		shape: o?.angularMomentum ? "angularMomentum" : "eccentricity",
		eccentricity: dec(o?.eccentricity),
		orbitMomentum: quantityText(o?.angularMomentum, "kgm2s"),
		inclination: dec(o?.inclination),
		ascendingNode: dec(o?.ascendingNode),
		periapsisArgument: dec(o?.periapsisArgument),
		meanAnomaly: dec(o?.meanAnomaly),
		epochDay: o?.epochDay === undefined ? "" : String(o.epochDay),
		rotates: s !== undefined,
		spinGiven: s?.angularMomentum ? "angularMomentum" : s?.solarDay ? "solarDay" : "period",
		spinPeriod: quantityText(s?.period, "h"),
		spinSolarDay: quantityText(s?.solarDay, "h"),
		spinMomentum: quantityText(s?.angularMomentum, "kgm2s"),
		retrograde: s?.retrograde ?? false,
		axialTilt: dec(s?.axialTilt),
		tiltDirection: dec(s?.tiltDirection),
		primeMeridian: dec(s?.primeMeridian),
		inertiaFactor: dec(s?.inertiaFactor),
	};
}

export type Result = { ok: true; value: BodyDraft } | { ok: false; message: string };

const typed = (t: { text: string } | string) => (typeof t === "string" ? t : t.text).trim() !== "";

/** The draft as a body, or its first problem. */
export function parseDraft(d: Draft, aliases: string[] | undefined): Result {
	if (d.name.trim() === "") return { ok: false, message: "A body needs a name." };
	const out: BodyDraft = { name: d.name.trim(), kind: d.kind, parent: d.parent };
	if (aliases && aliases.length > 0) out.aliases = aliases;
	const problems: string[] = [];
	// Each field's unit list matches its dimension, so the parsed quantity fits where it is set.
	const q = (t: QuantityText, label: string, set: (v: never) => void) => {
		const r = parseQuantity(t, label);
		if (!r.ok) problems.push(r.message);
		else if (r.value) set(r.value as never);
	};
	const n = (text: string, label: string, set: (v: Decimal) => void, min?: number, max?: number, maxExclusive?: boolean) => {
		const r = parseDecimalField(text, label, min, max, maxExclusive);
		if (!r.ok) problems.push(r.message);
		else if (r.value) set(r.value);
	};
	const fr = (t: FractionText, label: string, set: (v: Decimal) => void) => {
		const r = parseFraction(t, label);
		if (!r.ok) problems.push(r.message);
		else if (r.value) set(r.value);
	};
	if (d.kind === "system") return { ok: true, value: out };

	q(d.mass, "Mass", (v) => (out.mass = v));
	if (d.kind === "star") {
		q(d.radius, "Radius", (v) => (out.radius = v));
		q(d.luminosity, "Luminosity", (v) => (out.luminosity = v));
		q(d.temperature, "Temperature", (v) => (out.temperature = v));
		if (typed(d.radius) && typed(d.luminosity) && typed(d.temperature)) problems.push("Give at most two of radius, luminosity and temperature: any two fix the third.");
		const comp: NonNullable<BodyDraft["composition"]> = {};
		n(d.metallicity, "[Fe/H]", (v) => (comp.metallicity = v), -10, 10);
		fr(d.hydrogen, "Hydrogen (X)", (v) => (comp.hydrogen = v));
		fr(d.helium, "Helium (Y)", (v) => (comp.helium = v));
		fr(d.metals, "Metals (Z)", (v) => (comp.metals = v));
		if ([d.metallicity, d.hydrogen, d.helium, d.metals].filter(typed).length > 2) problems.push("Give at most two of [Fe/H], X, Y and Z: the others follow.");
		if (Object.keys(comp).length > 0) out.composition = comp;
		q(d.age, "Age", (v) => (out.age = v));
		fr(d.luminosityVariance, "Luminosity variance", (v) => (out.luminosityVariance = v));
		q(d.activityCycle, "Activity cycle", (v) => (out.activityCycle = v));
		q(d.magneticField, "Magnetic field", (v) => (out.magneticField = v));
		q(d.uvLuminosity, "UV luminosity", (v) => (out.uvLuminosity = v));
		q(d.xrayLuminosity, "X-ray luminosity", (v) => (out.xrayLuminosity = v));
		q(d.massLossRate, "Mass-loss rate", (v) => (out.massLossRate = v));
	} else {
		if (d.radiusGiven === "radius") q(d.radius, "Radius", (v) => (out.radius = v));
		else fr(d.coreMassFraction, "Core mass fraction", (v) => (out.coreMassFraction = v));
		fr(d.albedo, "Albedo", (v) => (out.albedo = v));
		if (d.appearance.trim() !== "") out.appearance = d.appearance.trim();
		if (d.surfaceGiven === "surfaceTemperature") q(d.surfaceTemperature, "Surface temperature", (v) => (out.surfaceTemperature = v));
		else n(d.greenhouse, "Greenhouse factor", (v) => (out.greenhouse = v), 0, 100);
		if (d.hasAtmosphere) {
			const gases: GasShare[] = [];
			q(d.pressure, "Surface pressure", (v) => (out.atmosphere = { pressure: v }));
			if (!out.atmosphere && problems.length === 0) problems.push("An atmosphere needs its surface pressure.");
			d.gases.forEach((g, i) => {
				const label = g.gas === OTHER_GAS ? g.name.trim() || `Gas ${i + 1}` : (GASES[g.gas]?.label ?? g.gas);
				const share: Partial<GasShare> = { gas: g.gas === OTHER_GAS ? g.name.trim() : g.gas };
				if (g.gas === OTHER_GAS && share.gas === "") problems.push(`Gas ${i + 1} needs a name.`);
				fr(g.fraction, label, (v) => (share.fraction = v));
				if (!share.fraction && !typed(g.fraction)) problems.push(`${label} needs its share.`);
				if (g.gas === OTHER_GAS) {
					n(g.molarMass, `${label}'s molar mass`, (v) => (share.molarMass = v), 0);
					if (!typed(g.molarMass)) problems.push(`${label} needs its molar mass, g/mol.`);
				}
				if (share.fraction) gases.push(share as GasShare);
			});
			if (out.atmosphere && d.gases.length > 0) out.atmosphere.gases = gases;
		}
	}
	if (d.orbits) {
		const o: OrbitDraft = {};
		if (d.size === "semiMajorAxis") q(d.semiMajorAxis, "Distance", (v) => (o.semiMajorAxis = v));
		else q(d.period, "Year", (v) => (o.period = v));
		if (!o.semiMajorAxis && !o.period && problems.length === 0) problems.push(d.size === "semiMajorAxis" ? "An orbit needs its distance." : "An orbit needs its year.");
		if (d.shape === "eccentricity") n(d.eccentricity, "Eccentricity", (v) => (o.eccentricity = v), 0, 1, true);
		else q(d.orbitMomentum, "Orbital angular momentum", (v) => (o.angularMomentum = v));
		n(d.inclination, "Inclination", (v) => (o.inclination = v), 0, 180);
		n(d.ascendingNode, "Ascending node", (v) => (o.ascendingNode = v), -360, 360);
		n(d.periapsisArgument, "Argument of periapsis", (v) => (o.periapsisArgument = v), -360, 360);
		n(d.meanAnomaly, "Mean anomaly", (v) => (o.meanAnomaly = v), -360, 360);
		if (d.epochDay.trim() !== "") {
			const day = Number(d.epochDay.trim().replace(/^−/, "-"));
			if (!Number.isSafeInteger(day)) problems.push("The epoch is a whole day of the timeline.");
			else o.epochDay = day;
		}
		if (o.meanAnomaly && o.epochDay === undefined) problems.push("A mean anomaly needs the day it holds on.");
		out.orbit = o;
	}
	if (d.rotates) {
		const s: SpinDraft = {};
		const given = { period: [d.spinPeriod, "Rotation period"], solarDay: [d.spinSolarDay, "Solar day"], angularMomentum: [d.spinMomentum, "Spin angular momentum"] } as const;
		const [text, label] = given[d.spinGiven];
		q(text, label, (v) => (s[d.spinGiven] = v));
		if (!s.period && !s.solarDay && !s.angularMomentum && problems.length === 0) problems.push(`Rotation needs its ${label.toLowerCase()}.`);
		if (d.retrograde) s.retrograde = true;
		n(d.axialTilt, "Axial tilt", (v) => (s.axialTilt = v), 0, 180);
		n(d.tiltDirection, "Tilt direction", (v) => (s.tiltDirection = v), 0, 360, true);
		n(d.primeMeridian, "Prime meridian", (v) => (s.primeMeridian = v), 0, 360, true);
		n(d.inertiaFactor, "Inertia factor", (v) => (s.inertiaFactor = v), 0, 1);
		out.spin = s;
	}
	return problems.length > 0 ? { ok: false, message: problems[0]! } : { ok: true, value: out };
}

/** JSON with sorted keys, to compare a parsed draft with the stored body whatever their key order. */
export function stable(v: unknown): string {
	return JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}
