// The Body editor's draft: what the user has typed and pinned, and how it becomes a body
// (docs/astronomy/view.md). Pure, so it is tested without a DOM.
//
// Each solving group (bulk, orbit shape, spin, greenhouse) keeps its stored inputs and, of those,
// which the user pinned, least recently edited first. Typing into a group's field pins it and
// releases what no longer fits (defaults first, then the oldest pin); the other fields of the
// group show the solved values. Fields of other classes are left out.
import type { BeltComposition, BodyClass, BodyDraft, BodyInfo, BodySubtype, Decimal, FormationOrigin, GasShare, MinorMaterial, QuantityUnit, RotationMode, TraitsDraft, Uuid, ValueId } from "@lorebat/protocol";
import { exactCounter, parseCounter } from "@lorebat/engine/calendar";
import { bulkGroup, CLASS_FIELDS, CLASS_SUBTYPES, CLASS_TRAITS, CLIMATE_GROUP, GASES, ORBIT_GROUP, pin, release, spinGroup, template, templateFor, type GroupSpec } from "@lorebat/engine/orbits";
import { formatDecimal, fractionText, parseDecimalField, parseFraction, parseQuantity, quantityText, type Dimension, type FractionText, type QuantityText } from "./quantity.js";

export type Group = "bulk" | "orbit" | "spin" | "climate";

export type FieldKind =
	| { kind: "qty"; dim: Dimension; unit: QuantityUnit }
	| { kind: "dec"; unit?: string; min?: number; max?: number; maxExclusive?: boolean }
	| { kind: "frac" }
	| { kind: "text" };

export interface FieldDef {
	/** Where it is stored, as a dotted path; also its help id. */
	path: string;
	label: string;
	kind: FieldKind;
	/** The solving group it is an input of. */
	group?: Group;
	/** The solved value shown when it isn't stored. */
	value?: ValueId;
}

const qty = (dim: Dimension, unit: QuantityUnit): FieldKind => ({ kind: "qty", dim, unit });
const deg = (min: number, max: number, maxExclusive = false): FieldKind => ({ kind: "dec", unit: "°", min, max, maxExclusive });
const FRAC: FieldKind = { kind: "frac" };

const list: FieldDef[] = [
	{ path: "age", label: "System age", kind: qty("time", "gigayear"), value: "age" },
	// Bulk.
	{ path: "bulk.mass", label: "Mass", kind: qty("mass", "earthMass"), group: "bulk", value: "mass" },
	{ path: "bulk.radius", label: "Radius", kind: qty("length", "km"), group: "bulk", value: "radius" },
	{ path: "bulk.luminosity", label: "Luminosity", kind: qty("luminosity", "solarLuminosity"), group: "bulk", value: "luminosity" },
	{ path: "bulk.temperature", label: "Temperature", kind: qty("temperature", "K"), group: "bulk", value: "temperature" },
	{ path: "bulk.spectralType", label: "Spectral type", kind: { kind: "text" }, group: "bulk" },
	{ path: "bulk.density", label: "Density", kind: qty("density", "gPerCm3"), group: "bulk", value: "density" },
	{ path: "bulk.gravity", label: "Surface gravity", kind: qty("acceleration", "mPerS2"), group: "bulk", value: "surfaceGravity" },
	{ path: "bulk.escapeVelocity", label: "Escape velocity", kind: qty("speed", "kmPerS"), group: "bulk", value: "escapeVelocity" },
	{ path: "bulk.coreMassFraction", label: "Core mass fraction", kind: FRAC, group: "bulk", value: "coreMassFraction" },
	{ path: "bulk.waterFraction", label: "Water fraction", kind: FRAC, group: "bulk", value: "waterFraction" },
	// Minor bodies.
	{ path: "axes.a", label: "Semi-axis a", kind: qty("length", "km"), value: "axisA" },
	{ path: "axes.b", label: "Semi-axis b", kind: qty("length", "km"), value: "axisB" },
	{ path: "axes.c", label: "Semi-axis c", kind: qty("length", "km"), value: "axisC" },
	// Orbit.
	{ path: "orbit.semiMajorAxis", label: "Semi-major axis", kind: qty("length", "au"), group: "orbit", value: "semiMajorAxis" },
	{ path: "orbit.period", label: "Orbital period", kind: qty("time", "earthDay"), group: "orbit", value: "period" },
	{ path: "orbit.eccentricity", label: "Eccentricity", kind: { kind: "dec", min: 0, max: 1, maxExclusive: true }, group: "orbit", value: "eccentricity" },
	{ path: "orbit.periapsis", label: "Periapsis", kind: qty("length", "au"), group: "orbit", value: "periapsis" },
	{ path: "orbit.apoapsis", label: "Apoapsis", kind: qty("length", "au"), group: "orbit", value: "apoapsis" },
	{ path: "orbit.inclination", label: "Inclination", kind: deg(0, 180), value: "inclination" },
	{ path: "orbit.ascendingNode", label: "Ascending node", kind: deg(-360, 360), value: "ascendingNode" },
	{ path: "orbit.periapsisArgument", label: "Argument of periapsis", kind: deg(-360, 360), value: "periapsisArgument" },
	{ path: "orbit.meanAnomaly", label: "Mean anomaly", kind: deg(-360, 360), value: "meanAnomaly" },
	// Spin.
	{ path: "spin.period", label: "Rotation period", kind: qty("time", "h"), group: "spin", value: "rotationPeriod" },
	{ path: "spin.solarDay", label: "Solar day", kind: qty("time", "h"), group: "spin", value: "solarDay" },
	{ path: "spin.axialTilt", label: "Axial tilt", kind: deg(0, 180), value: "axialTilt" },
	{ path: "spin.tiltDirection", label: "Tilt direction", kind: deg(0, 360, true) },
	{ path: "spin.primeMeridian", label: "Prime meridian", kind: deg(0, 360, true) },
	// Light and surface.
	{ path: "albedo", label: "Bond albedo", kind: FRAC, value: "albedo" },
	{ path: "climate.opticalDepth", label: "Optical depth", kind: { kind: "dec", min: 0 }, group: "climate", value: "opticalDepth" },
	{ path: "climate.surfaceTemperature", label: "Surface temperature", kind: qty("temperature", "celsius"), group: "climate", value: "surfaceTemperature" },
	{ path: "climate.warming", label: "Greenhouse warming", kind: { kind: "dec", unit: "K", min: 0 }, group: "climate", value: "greenhouseWarming" },
	{ path: "climate.greenhouseFactor", label: "Greenhouse factor", kind: { kind: "dec", min: 1 }, group: "climate", value: "greenhouseFactor" },
	{ path: "atmosphere.pressure", label: "Surface pressure", kind: qty("pressure", "kPa"), value: "pressure" },
	{ path: "atmosphere.exobaseTemperature", label: "Exobase temperature", kind: qty("temperature", "K"), value: "exobaseTemperature" },
	{ path: "oceanCoverage", label: "Ocean coverage", kind: FRAC, value: "oceanCoverage" },
	// Interior.
	{ path: "inertiaFactor", label: "Moment of inertia factor", kind: { kind: "dec", min: 0, max: 0.4 }, value: "inertiaFactor" },
	{ path: "tidalResponse", label: "Tidal response k₂/Q", kind: { kind: "dec", min: 0, max: 1 }, value: "tidalResponse" },
	{ path: "magneticField", label: "Magnetic field", kind: qty("magneticField", "gauss"), value: "magneticField" },
	{ path: "internalHeat", label: "Internal heat", kind: qty("luminosity", "W"), value: "internalHeat" },
	{ path: "coreMass", label: "Core mass", kind: qty("mass", "earthMass"), value: "coreMass" },
	// Stars and remnants.
	{ path: "metallicity", label: "Metallicity [Fe/H]", kind: { kind: "dec", unit: "dex", min: -5, max: 2 }, value: "metallicity" },
	{ path: "variability", label: "Variability", kind: FRAC, value: "variability" },
	{ path: "activityCycle.period", label: "Activity cycle", kind: qty("time", "julianYear"), value: "activityPeriod" },
	{ path: "activityCycle.amplitude", label: "Activity amplitude", kind: FRAC, value: "activityAmplitude" },
	{ path: "coolingAge", label: "Cooling age", kind: qty("time", "gigayear"), value: "coolingAge" },
	{ path: "blackHoleSpin", label: "Spin a*", kind: { kind: "dec", min: 0, max: 1, maxExclusive: true }, value: "blackHoleSpin" },
	{ path: "accretion.rate", label: "Accretion rate", kind: qty("massRate", "solarMassPerYear"), value: "accretionRate" },
	{ path: "accretion.efficiency", label: "Accretion efficiency", kind: FRAC, value: "accretionEfficiency" },
	// Belts.
	{ path: "belt.innerRadius", label: "Inner radius", kind: qty("length", "au"), value: "innerRadius" },
	{ path: "belt.outerRadius", label: "Outer radius", kind: qty("length", "au"), value: "outerRadius" },
	{ path: "belt.mass", label: "Mass", kind: qty("mass", "kg"), value: "mass" },
	{ path: "belt.thickness", label: "Thickness", kind: qty("length", "km"), value: "thickness" },
	{ path: "belt.inclination", label: "Inclination", kind: deg(0, 180), value: "inclination" },
];

export const FIELDS: Readonly<Record<string, FieldDef>> = Object.fromEntries(list.map((f) => [f.path, f]));

/** A gas row: a known id, or "other" with a name and a molar mass. */
export interface GasText {
	gas: string;
	name: string;
	fraction: FractionText;
	molarMass: string;
}

export const OTHER_GAS = "other";

export type FieldText = QuantityText | FractionText | string;

/** What the user has typed. */
export interface Draft {
	name: string;
	class: BodyClass;
	subtype: BodySubtype | "";
	parent: Uuid | null;
	origin: FormationOrigin | "";
	handwave: boolean;
	notes: string;
	appearance: string;
	features: string;
	/** Every field's text, by path; empty when not stored. */
	text: Record<string, FieldText>;
	/** Each group's stored inputs. */
	inputs: Record<Group, string[]>;
	/** Each group's pinned inputs, least recently edited first. */
	pinned: Record<Group, string[]>;
	/** Whether rotation is given at all. */
	rotates: boolean;
	mode: RotationMode;
	resonance: { p: string; q: string };
	slowBranch: boolean;
	/** The orbit's epoch as counter text (t = 11,036 d 00:00:00); empty for t = 0. */
	epoch: string;
	material: MinorMaterial | "";
	beltComposition: BeltComposition;
	hasAtmosphere: boolean;
	gases: GasText[];
	traits: TraitsDraft;
	member: Uuid | "";
}

const GROUPS: Group[] = ["bulk", "orbit", "spin", "climate"];

/** The group's spec for the draft's class and rotation. */
export function groupSpec(d: Pick<Draft, "class" | "subtype" | "mode">, g: Group): GroupSpec<string> {
	switch (g) {
		case "bulk":
			return bulkGroup(d.class, d.subtype || undefined);
		case "orbit":
			return ORBIT_GROUP;
		case "spin":
			return spinGroup(d.mode);
		case "climate":
			return CLIMATE_GROUP;
	}
}

/** The fields of a group the draft shows. */
export function groupFields(d: Draft, g: Group): FieldDef[] {
	return groupSpec(d, g).fields.map((f) => FIELDS[`${g}.${f}`]!).filter(Boolean);
}

const get = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), o);

function textOf(f: FieldDef, v: unknown): FieldText {
	switch (f.kind.kind) {
		case "qty":
			return quantityText(v as never, f.kind.unit);
		case "frac":
			return fractionText(v as Decimal | undefined);
		case "dec":
			return v ? formatDecimal(v as Decimal) : "";
		case "text":
			return typeof v === "string" ? v : "";
	}
}

export function gasText(g: GasShare | undefined): GasText {
	if (!g) return { gas: "N2", name: "", fraction: { text: "", unit: "percent" }, molarMass: "" };
	const known = Object.hasOwn(GASES, g.gas);
	return { gas: known ? g.gas : OTHER_GAS, name: known ? "" : g.gas, fraction: fractionText(g.fraction), molarMass: g.molarMass ? formatDecimal(g.molarMass) : "" };
}

/** The draft of a stored body (or of a body's fields, such as a template's). */
export function draftOfGiven(g: BodyDraft): Draft {
	const text: Record<string, FieldText> = {};
	for (const f of list) text[f.path] = textOf(f, get(g, f.path));
	const inputs = {} as Record<Group, string[]>;
	const pinned = {} as Record<Group, string[]>;
	for (const grp of GROUPS) {
		const stored = (get(g, grp) ?? {}) as Record<string, unknown> & { pinned?: string[] };
		inputs[grp] = Object.keys(stored).filter((k) => k !== "pinned" && FIELDS[`${grp}.${k}`]?.group === grp);
		pinned[grp] = (stored.pinned ?? []).filter((k) => inputs[grp].includes(k));
	}
	return {
		name: g.name,
		class: g.class,
		subtype: g.subtype ?? "",
		parent: g.parent,
		origin: g.origin ?? "",
		handwave: g.handwave ?? false,
		notes: g.notes ?? "",
		appearance: g.appearance ?? "",
		features: g.features ?? "",
		text,
		inputs,
		pinned,
		rotates: g.spin !== undefined,
		mode: g.spin?.mode ?? "free",
		resonance: { p: String(g.spin?.resonance?.p ?? 3), q: String(g.spin?.resonance?.q ?? 2) },
		slowBranch: g.spin?.slowBranch ?? false,
		epoch: g.orbit?.epoch === undefined ? "" : exactCounter(g.orbit.epoch),
		material: g.material ?? "",
		beltComposition: g.belt?.composition ?? "rock",
		hasAtmosphere: g.atmosphere !== undefined,
		gases: (g.atmosphere?.gases ?? []).map(gasText),
		traits: { ...g.traits },
		member: g.member ?? "",
	};
}

export function draftOf(b: BodyInfo): Draft {
	return draftOfGiven(b.given);
}

/** Whether a field is stored: pinned, or a default. */
export function stateOf(d: Draft, path: string): "pinned" | "default" | null {
	const f = FIELDS[path];
	if (!f?.group) return null;
	const key = path.slice(f.group.length + 1);
	if (d.pinned[f.group].includes(key)) return "pinned";
	return d.inputs[f.group].includes(key) ? "default" : null;
}

/**
 * Pins a group's field (typed into or clicked): returns the defaults it released, whose text is
 * cleared so they show the solved value again. A field blocked by other pins is left alone.
 */
export function pinField(d: Draft, path: string): string[] {
	const f = FIELDS[path]!;
	const g = f.group!;
	const r = pin(groupSpec(d, g), { inputs: d.inputs[g], pinned: d.pinned[g] }, path.slice(g.length + 1));
	if (r.blockedBy.length > 0) return [];
	d.inputs[g] = r.inputs;
	d.pinned[g] = r.pinned;
	const gone = r.released.map((k) => `${g}.${k}`);
	for (const p of gone) clearText(d, p);
	return gone;
}

/** What pinning a field would release, to name it before the user types. */
export function releasedBy(d: Draft, path: string): string[] {
	const f = FIELDS[path];
	if (!f?.group) return [];
	const g = f.group;
	const key = path.slice(g.length + 1);
	if (d.pinned[g].includes(key)) return [];
	return pin(groupSpec(d, g), { inputs: d.inputs[g], pinned: d.pinned[g] }, key).released.map((k) => `${g}.${k}`);
}

/** The pinned fields that keep this one from being set; empty when it can be. */
export function blockedBy(d: Draft, path: string): string[] {
	const f = FIELDS[path];
	if (!f?.group) return [];
	const g = f.group;
	return pin(groupSpec(d, g), { inputs: d.inputs[g], pinned: d.pinned[g] }, path.slice(g.length + 1)).blockedBy.map((k) => `${g}.${k}`);
}

/** Unpins a field. It becomes derived if the group holds without it, else stays as a default. */
export function unpinField(d: Draft, path: string): void {
	const f = FIELDS[path]!;
	const g = f.group!;
	const r = release(groupSpec(d, g), { inputs: d.inputs[g], pinned: d.pinned[g] }, path.slice(g.length + 1));
	d.inputs[g] = r.inputs;
	d.pinned[g] = r.pinned;
	if (!r.kept) clearText(d, path);
}

function clearText(d: Draft, path: string): void {
	const t = d.text[path];
	if (t === undefined) return;
	if (typeof t === "string") d.text[path] = "";
	else t.text = "";
}

/**
 * Switches the draft to another class (or subtype). The new class starts from its template's
 * physical values; what both share (name, place, orbit, rotation, notes) is kept.
 */
export function changeClass(d: Draft, cls: BodyClass, subtype: BodySubtype | "" = CLASS_SUBTYPES[cls][0] ?? ""): Draft {
	const t = draftOfGiven({ name: d.name, parent: d.parent, ...template(templateFor(cls, subtype || undefined)) } as BodyDraft);
	const keep = (from: Draft, to: Draft, prefix: string) => {
		for (const p of Object.keys(from.text)) if (p.startsWith(prefix)) to.text[p] = from.text[p]!;
	};
	if (cls !== "belt" && d.class !== "belt") {
		keep(d, t, "orbit.");
		keep(d, t, "spin.");
		t.inputs.orbit = d.inputs.orbit;
		t.pinned.orbit = d.pinned.orbit;
		t.inputs.spin = d.inputs.spin;
		t.pinned.spin = d.pinned.spin;
		t.rotates = d.rotates;
		t.mode = d.mode;
		t.resonance = d.resonance;
		t.epoch = d.epoch;
	}
	t.subtype = subtype;
	t.text["age"] = d.text["age"]!;
	Object.assign(t, { origin: d.origin, handwave: d.handwave, notes: d.notes, appearance: d.appearance });
	return t;
}

export type Result = { ok: true; value: BodyDraft } | { ok: false; message: string };

const typed = (t: FieldText) => (typeof t === "string" ? t : t.text).trim() !== "";

/** Sets a dotted path on an object, making the objects on the way. */
function put(o: Record<string, unknown>, path: string, v: unknown): void {
	const keys = path.split(".");
	let at = o;
	for (const k of keys.slice(0, -1)) at = (at[k] ??= {}) as Record<string, unknown>;
	at[keys.at(-1)!] = v;
}

/** The draft as a body, or its first problem. */
export function parseDraft(d: Draft, aliases: string[] | undefined): Result {
	if (d.name.trim() === "") return { ok: false, message: "A body needs a name." };
	const allowed = new Set<string>(CLASS_FIELDS[d.class]);
	const out: BodyDraft = { name: d.name.trim(), class: d.class, parent: d.parent };
	const o = out as unknown as Record<string, unknown>;
	if (aliases && aliases.length > 0) out.aliases = aliases;
	if (allowed.has("subtype") && d.subtype) out.subtype = d.subtype;
	if (d.origin) out.origin = d.origin;
	if (d.handwave) out.handwave = true;
	if (d.notes.trim()) out.notes = d.notes.trim();
	if (d.appearance.trim()) out.appearance = d.appearance.trim();
	if (allowed.has("features") && d.features.trim()) out.features = d.features.trim();
	const problems: string[] = [];
	const value = (f: FieldDef): unknown => {
		const t = d.text[f.path]!;
		const k = f.kind;
		const r = k.kind === "qty" ? parseQuantity(t as QuantityText, f.label) : k.kind === "frac" ? parseFraction(t as FractionText, f.label) : k.kind === "dec" ? parseDecimalField(t as string, f.label, k.min, k.max, k.maxExclusive) : { ok: true as const, value: (t as string).trim() || undefined };
		if (!r.ok) problems.push(r.message);
		return r.ok ? r.value : undefined;
	};
	const section = (path: string) => path.split(".")[0]!;
	const central = d.parent === null;
	for (const f of list) {
		const top = section(f.path);
		if (f.path === "age" ? !central : !allowed.has(top)) continue;
		if (top === "orbit" && central) continue;
		if (top === "spin" && !d.rotates) continue;
		if (central && (f.path === "spin.axialTilt" || f.path === "spin.tiltDirection")) continue;
		if (top === "atmosphere" && !d.hasAtmosphere) continue;
		if (top === "climate" && d.class !== "terrestrial") continue;
		if (f.group) {
			const key = f.path.slice(f.group.length + 1);
			if (!d.inputs[f.group].includes(key)) continue;
			if (!groupSpec(d, f.group).fields.includes(key)) continue;
		}
		if (f.path === "bulk.spectralType") {
			const t = (d.text[f.path] as string).trim().toUpperCase();
			if (t && !/^[OBAFGKMLTY]([0-9](\.[0-9]+)?)?$/.test(t)) problems.push("A spectral type is a letter of OBAFGKMLTY and a subclass 0–9, such as G2.");
			else if (t) put(o, f.path, t);
			continue;
		}
		const v = value(f);
		if (v !== undefined) put(o, f.path, v);
		else if (f.group && typed(d.text[f.path]!) === false) {
			const key = f.path.slice(f.group.length + 1);
			if (d.inputs[f.group].includes(key)) problems.push(`${f.label} is pinned but empty: type a value or unpin it.`);
		}
	}
	for (const g of GROUPS) {
		const at = o[g] as Record<string, unknown> | undefined;
		const pins = d.pinned[g].filter((k) => at?.[k] !== undefined);
		if (at && pins.length > 0) at["pinned"] = pins;
	}
	// The rest of the orbit and rotation.
	if (allowed.has("orbit") && !central) {
		if (d.epoch.trim() !== "") {
			const t = parseCounter(d.epoch);
			if (t === null) problems.push("The epoch is a time since t = 0, such as 11036 d or 30.2 yr.");
			else (out.orbit ??= {}).epoch = t;
		}
		if (!out.orbit) problems.push("A body that orbits another needs its orbit: pin its semi-major axis or period.");
	} else delete out.orbit;
	if (d.rotates && allowed.has("spin")) {
		const spin = (out.spin ??= {});
		if (d.mode !== "free") {
			spin.mode = d.mode;
			delete spin.period;
			delete spin.solarDay;
			delete spin.pinned;
		}
		if (d.mode === "resonant") {
			const p = Number(d.resonance.p), q = Number(d.resonance.q);
			if (!(Number.isInteger(p) && p >= 1 && p <= 1000 && Number.isInteger(q) && q >= 1 && q <= 1000)) problems.push("A resonance is two whole numbers, p rotations per q orbits.");
			else spin.resonance = { p, q };
		}
		if (d.mode === "free" && d.slowBranch && spin.solarDay) spin.slowBranch = true;
	} else delete out.spin;
	if (allowed.has("material") && d.material) out.material = d.material;
	if (allowed.has("member") && d.member) out.member = d.member;
	if (d.class === "belt") {
		const belt = (out.belt ?? {}) as Partial<NonNullable<BodyDraft["belt"]>>;
		belt.composition = d.beltComposition;
		if (!belt.innerRadius || !belt.outerRadius || !belt.mass) problems.push("A belt needs its inner and outer radius and its mass.");
		out.belt = belt as NonNullable<BodyDraft["belt"]>;
	}
	if (allowed.has("axes")) {
		const axes = out.axes as Partial<NonNullable<BodyDraft["axes"]>> | undefined;
		if (axes && !(axes.a && axes.b && axes.c)) problems.push("Give all three semi-axes, or none.");
	}
	if (allowed.has("accretion") && out.accretion && !out.accretion.rate) problems.push("An accretion efficiency needs its accretion rate.");
	if (d.hasAtmosphere && allowed.has("atmosphere")) {
		const atmo = (out.atmosphere ??= {});
		if (d.class === "terrestrial" && !atmo.pressure && problems.length === 0) problems.push("An atmosphere needs its surface pressure.");
		if (d.class !== "terrestrial") delete atmo.pressure;
		const gases: GasShare[] = [];
		d.gases.forEach((g, i) => {
			const label = g.gas === OTHER_GAS ? g.name.trim() || `Gas ${i + 1}` : (GASES[g.gas]?.label ?? g.gas);
			const share: Partial<GasShare> = { gas: g.gas === OTHER_GAS ? g.name.trim() : g.gas };
			if (g.gas === OTHER_GAS && share.gas === "") problems.push(`Gas ${i + 1} needs a name.`);
			const r = parseFraction(g.fraction, label);
			if (!r.ok) problems.push(r.message);
			else if (r.value) share.fraction = r.value;
			else problems.push(`${label} needs its share.`);
			if (g.gas === OTHER_GAS) {
				const m = parseDecimalField(g.molarMass, `${label}'s molar mass`, 0);
				if (!m.ok) problems.push(m.message);
				else if (m.value) share.molarMass = m.value;
				else problems.push(`${label} needs its molar mass, g/mol.`);
			}
			if (share.fraction) gases.push(share as GasShare);
		});
		if (gases.length > 0) atmo.gases = gases;
		if (Object.keys(atmo).length === 0) delete out.atmosphere;
	}
	const traits = Object.fromEntries(CLASS_TRAITS[d.class].filter((t) => d.traits[t] !== undefined).map((t) => [t, d.traits[t]]));
	if (Object.keys(traits).length > 0) out.traits = traits;
	return problems.length > 0 ? { ok: false, message: problems[0]! } : { ok: true, value: out };
}

/** JSON with sorted keys, to compare a parsed draft with the stored body whatever their key order. */
export function stable(v: unknown): string {
	return JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}
