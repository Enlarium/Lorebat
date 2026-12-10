// The physical solving group of each class: docs/design/astronomy.md#solving-groups.
//
// Each solver takes the group's inputs in SI (and a spectral type as text) and gives every field
// of the group, the values a model would give for those pinned over it, or an error naming the
// input with no physical solution. Pure.
import { bulkMeasure, massRadiusFromPair, type BulkKey } from "./derived.js";
import { solvePositive } from "./brent.js";
import { giantMassFrom, giantRadius } from "./giants.js";
import { NEUTRON_STAR_RADIUS, whiteDwarfLuminosity, whiteDwarfRadius } from "./remnants.js";
import * as stars from "./stars.js";
import { coreMassFractionOf, dryMass, dryRadius, waterFractionOf, wetMass, wetRadius } from "./terrestrial.js";
import type { BulkField, GiantType, RemnantType } from "./types.js";
import { EARTH_MASS, SOLAR_LUMINOSITY, SOLAR_MASS, SOLAR_RADIUS } from "./units.js";

export type BulkInputs = Partial<Record<Exclude<BulkField, "spectralType">, number>> & { spectralType?: string };

export interface BulkResult {
	mass: number | null;
	radius: number | null;
	luminosity?: number | null;
	temperature?: number | null;
	coreMassFraction?: number | null;
	waterFraction?: number | null;
	/** The fit's value of a field pinned over it. */
	models: { radius?: number; luminosity?: number };
	error?: { message: string; field: BulkField };
}

const SIZE_KEYS: readonly BulkKey[] = ["mass", "radius", "density", "gravity", "escapeVelocity"];
const sizeInputs = (x: BulkInputs) => SIZE_KEYS.filter((k) => x[k] !== undefined);

/**
 * Mass from one size measure and a radius that follows from the mass: solved numerically over a
 * wide range of masses.
 */
function massFromFit(key: BulkKey, target: number, radiusOf: (m: number) => number | null, lo: number, hi: number): number | null {
	if (key === "mass") return target;
	return solvePositive((m) => {
		const r = radiusOf(m);
		return r !== null && r > 0 ? bulkMeasure(key, m, r) - target : NaN;
	}, lo, hi);
}

/** A star: mass and the main-sequence fits, or the pinned values over them. */
export function starBulk(x: BulkInputs): BulkResult {
	const models: BulkResult["models"] = {};
	let Msun: number | null = null;
	let typeT: number | null = null;
	if (x.mass !== undefined) Msun = x.mass / SOLAR_MASS;
	else if (x.luminosity !== undefined) Msun = stars.massFromLuminosity(x.luminosity / SOLAR_LUMINOSITY);
	else if (x.radius !== undefined) Msun = stars.massFromRadius(x.radius / SOLAR_RADIUS);
	else if (x.temperature !== undefined) Msun = stars.massFromTemperature(x.temperature);
	else if (x.spectralType !== undefined) {
		typeT = stars.temperatureOfClass(x.spectralType);
		if (typeT === null) return { mass: null, radius: null, models, error: { message: `"${x.spectralType}" isn't a spectral type such as G2.`, field: "spectralType" } };
		Msun = stars.massFromTemperature(typeT);
	}
	if (Msun === null || !(Msun > 0)) {
		const field = (["mass", "luminosity", "radius", "temperature", "spectralType"] as const).find((f) => x[f] !== undefined) ?? "mass";
		return { mass: null, radius: null, models, error: { message: "No main-sequence star has this value.", field } };
	}
	const m = Msun * SOLAR_MASS;
	const Lfit = stars.fitLuminosity(Msun) * SOLAR_LUMINOSITY;
	const Rfit = stars.fitRadius(Msun) * SOLAR_RADIUS;
	// The fits fill luminosity, then radius, until two of L, R and T_eff are known; Stefan–Boltzmann
	// gives the third.
	let L = x.luminosity ?? null, R = x.radius ?? null;
	const T = x.temperature ?? typeT;
	const known = () => [L, R, T].filter((v) => v !== null).length;
	if (known() < 2 && L === null) L = Lfit;
	if (known() < 2 && R === null) R = Rfit;
	if (x.mass !== undefined) {
		if (x.luminosity !== undefined) models.luminosity = Lfit;
		if (x.radius !== undefined) models.radius = Rfit;
	}
	const sb = stars.stefanBoltzmann(R, L, L !== null && R !== null ? null : T);
	return { mass: m, radius: sb.R, luminosity: sb.L, temperature: sb.T, models };
}

/** A remnant: mass, with the radius and luminosity from their models unless pinned. */
export function remnantBulk(subtype: RemnantType | undefined, x: BulkInputs, coolingAge: number | null): BulkResult {
	const models: BulkResult["models"] = {};
	const m = x.mass ?? null;
	if (m === null || !(m > 0)) return { mass: null, radius: null, models, error: { message: "A remnant needs a mass.", field: "mass" } };
	if (subtype === "blackHole") return { mass: m, radius: null, luminosity: null, temperature: null, models };
	let R: number | null, L: number | null;
	if (subtype === "neutronStar") {
		R = x.radius ?? NEUTRON_STAR_RADIUS;
		L = x.luminosity ?? null;
		if (x.radius !== undefined) models.radius = NEUTRON_STAR_RADIUS;
	} else {
		const Rm = whiteDwarfRadius(m);
		const Lm = whiteDwarfLuminosity(m, coolingAge);
		if (Rm === null && x.radius === undefined) return { mass: m, radius: null, models, error: { message: "A white dwarf can't be as heavy as the Chandrasekhar mass, 1.44 solar masses.", field: "mass" } };
		R = x.radius ?? Rm;
		L = x.luminosity ?? Lm;
		if (x.radius !== undefined && Rm !== null) models.radius = Rm;
		if (x.luminosity !== undefined && Lm !== null) models.luminosity = Lm;
	}
	const T = stars.stefanBoltzmann(R, L, null).T;
	return { mass: m, radius: R, luminosity: L, temperature: T, models };
}

/** A giant: the radius from the mass fit with one input, or any two inputs as given. */
export function giantBulk(subtype: GiantType | undefined, x: BulkInputs): BulkResult {
	const models: BulkResult["models"] = {};
	const keys = sizeInputs(x);
	if (keys.length >= 2) {
		const mr = massRadiusFromPair(Object.fromEntries(keys.slice(0, 2).map((k) => [k, x[k]])));
		if (!mr) return { mass: null, radius: null, models, error: { message: "These two values fit no body.", field: keys[1]! } };
		const fit = giantRadius(mr.mass);
		if (fit !== null) models.radius = fit;
		return { mass: mr.mass, radius: mr.radius, models };
	}
	const key = keys[0];
	if (key === undefined) return { mass: null, radius: null, models, error: { message: "A giant needs a mass, or another of its size.", field: "mass" } };
	const m = key === "mass" ? x.mass! : giantMassFrom((mm, r) => bulkMeasure(key, mm, r), x[key]!, subtype);
	const r = m === null ? null : giantRadius(m);
	if (m === null || r === null) return { mass: null, radius: null, models, error: { message: "No giant on the mass–radius fit has this value; pin a second value.", field: key } };
	return { mass: m, radius: r, models };
}

/**
 * A terrestrial body: two of the size measures, or one with the core mass fraction (dry) or the
 * water mass fraction (water-rich, with the core mass fraction as an optional third).
 */
export function terrestrialBulk(x: BulkInputs): BulkResult {
	const models: BulkResult["models"] = {};
	const keys = sizeInputs(x);
	const cmf = x.coreMassFraction;
	const W = x.waterFraction;
	const fail = (message: string, field: BulkField): BulkResult => ({ mass: null, radius: null, models, error: { message, field } });
	if (cmf !== undefined && !(cmf >= 0 && cmf <= 1)) return fail("A core mass fraction must be from 0 to 1.", "coreMassFraction");
	if (W !== undefined && !(W >= 0 && W <= 1)) return fail("A water mass fraction must be from 0 to 1.", "waterFraction");
	const LO = 1e-8 * EARTH_MASS, HI = 1e4 * EARTH_MASS;
	if (W !== undefined && W > 0) {
		const key = keys[0];
		if (key === undefined) return fail("A water-rich body needs one of its mass, radius, density, gravity and escape velocity.", "mass");
		const m = key === "radius" ? wetMass(x.radius!, W) : massFromFit(key, x[key]!, (mm) => wetRadius(mm, W), LO, HI);
		const r = m === null ? null : wetRadius(m, W);
		if (m === null || r === null || !(r > 0)) return fail("No water-rich body of this composition has this value.", key);
		return { mass: m, radius: r, coreMassFraction: cmf ?? null, waterFraction: W, models };
	}
	if (cmf !== undefined && keys.length === 1) {
		const key = keys[0]!;
		const m = key === "radius" ? dryMass(x.radius!, cmf) : massFromFit(key, x[key]!, (mm) => dryRadius(mm, cmf), LO, HI);
		const r = m === null ? null : dryRadius(m, cmf);
		if (m === null || r === null || !(r > 0)) return fail("No body of this core mass fraction has this value.", key);
		return { mass: m, radius: r, coreMassFraction: cmf, waterFraction: 0, models };
	}
	if (keys.length < 2) return fail("A terrestrial body needs two of mass, radius, density, gravity, escape velocity and core mass fraction.", keys[0] ?? "mass");
	const mr = massRadiusFromPair(Object.fromEntries(keys.slice(0, 2).map((k) => [k, x[k]])));
	if (!mr) return fail("These two values fit no body.", keys[1]!);
	const c = coreMassFractionOf(mr.mass, mr.radius);
	if (c !== null && c > 1) return { ...mr, coreMassFraction: c, waterFraction: 0, models, error: { message: "This body would be denser than pure iron: its core mass fraction comes out above 1.", field: "coreMassFraction" } };
	if (c !== null && c < 0) {
		const w = waterFractionOf(mr.mass, mr.radius);
		const hint = w !== null && w >= 0 && w <= 1 ? ` It fits a water mass fraction of ${Math.round(w * 1000) / 10} %: pin that to make it icy or an ocean world.` : "";
		return { ...mr, coreMassFraction: c, waterFraction: 0, models, error: { message: `This body is too light for rock and iron alone.${hint}`, field: "waterFraction" } };
	}
	return { ...mr, coreMassFraction: c, waterFraction: 0, models };
}

/** A minor body: its radius from its semi-axes, its mass from one of mass, density, gravity and escape velocity. */
export function minorBulk(x: BulkInputs, meanRadius: number | null, defaultDensity: number): BulkResult & { densityDefault: boolean } {
	const models: BulkResult["models"] = {};
	if (meanRadius === null || !(meanRadius > 0)) return { mass: x.mass ?? null, radius: null, models, densityDefault: false, error: { message: "A minor body needs its three semi-axes.", field: "mass" } };
	const key = sizeInputs(x).find((k) => k !== "radius");
	if (key === undefined) return { mass: bulkMeasure("mass", (defaultDensity * 4 * Math.PI * meanRadius ** 3) / 3, meanRadius), radius: meanRadius, models, densityDefault: true };
	const v = x[key]!;
	const r = meanRadius;
	const G = 6.6743e-11;
	const m = key === "mass" ? v : key === "density" ? (v * 4 * Math.PI * r ** 3) / 3 : key === "gravity" ? (v * r * r) / G : (v * v * r) / (2 * G);
	return { mass: m, radius: r, models, densityDefault: false };
}
