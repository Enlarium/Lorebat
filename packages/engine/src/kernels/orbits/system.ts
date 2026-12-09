// Solving a set of bodies: docs/design/astronomy.md.
//
// Pure: takes bodies as stored and the timeline's day length, gives what follows from them. No
// store, so golden vectors can drive it directly.
import type { BodyDerived, BodyDraft, BodyWarning, PlanetDerived, Sourced } from "./types.js";

type Uuid = string;
import { axisFromPeriod, eccentricityFromMomentum, orbitalMomentum, orbitPath, periodFromAxis, positionAt, spinMomentum, spinPeriod, type Elements, type Vec3 } from "./kepler.js";
import * as d from "./derived.js";
import * as stars from "./stars.js";
import * as planets from "./planets.js";
import { decimalValue, G, SOLAR_LUMINOSITY, toSI, AU } from "./units.js";
import { equatorialAxes } from "./orientation.js";
import type { Axes } from "./vec.js";

export interface BodyRecord extends BodyDraft {
	uuid: Uuid;
}

export interface SolvedBody {
	record: BodyRecord;
	system: Uuid | null;
	children: Uuid[];
	depth: number;
	derived: BodyDerived;
	/** Full elements when the orbit can be placed: a, e and period all known. */
	elements: Elements | null;
	/** The orbit's epoch day, which is also the spin epoch (the day `primeMeridian` holds on). */
	epochDay: number;
	/** Equatorial axes in the system's frame: x to the equinox, z along the north pole. */
	equator: Axes;
	warnings: BodyWarning[];
}

export interface Solution {
	bodies: Map<Uuid, SolvedBody>;
	/** Systems, then bodies in each system depth first, then bodies outside any system. */
	order: Uuid[];
	systems: Uuid[];
	dayLengthMs: number;
}

/** A child of a system with mass above this share of the system's orbits it mutually. */
const MUTUAL_SHARE = 0.01;
const DEFAULT_INERTIA = 0.4;
const EARTH_INSOLATION = SOLAR_LUMINOSITY / (4 * Math.PI * AU * AU);

const emptyDerived = (): BodyDerived => ({
	mass: 0,
	totalMass: 0,
	centralMass: null,
	mu: null,
	semiMajorAxis: null,
	period: null,
	eccentricity: null,
	orbitalMomentum: null,
	periapsis: null,
	apoapsis: null,
	rotationPeriod: null,
	spinMomentum: null,
	solarDay: null,
	synodicPeriod: null,
	radius: null,
	luminosity: null,
	surfaceGravity: null,
	escapeVelocity: null,
	density: null,
	insolation: null,
	insolationEarth: null,
	equilibriumTemperature: null,
	habitableZone: null,
	hillRadius: null,
	rocheLimit: null,
	star: null,
	planet: null,
});

export function solve(records: readonly BodyRecord[], dayLengthMs: number): Solution {
	const byId = new Map(records.map((r) => [r.uuid, r]));
	const si = (q: Parameters<typeof toSI>[0] | undefined) => (q ? toSI(q, dayLengthMs) : null);
	const bodies = new Map<Uuid, SolvedBody>();
	for (const r of records) {
		bodies.set(r.uuid, { record: r, system: null, children: [], depth: 0, derived: emptyDerived(), elements: null, epochDay: r.orbit?.epochDay ?? 0, equator: equatorialAxes(null, 0, 0), warnings: [] });
	}
	const warn = (b: SolvedBody, code: BodyWarning["code"], message: string, subjects: Uuid[] = [b.record.uuid]) => b.warnings.push({ code, message, subjects });

	// Tree: which bodies reach a system through their parents. The others (a loop, a missing
	// parent) are shown but get no physics that needs their parents.
	const placed = new Set<Uuid>();
	for (const b of bodies.values()) {
		const seen: Uuid[] = [];
		let at: BodyRecord | undefined = b.record;
		while (at && at.parent !== null && !seen.includes(at.uuid)) {
			seen.push(at.uuid);
			at = byId.get(at.parent);
		}
		if (!at) warn(b, "parentMissing", `${b.record.name} orbits a body that doesn't exist.`);
		else if (at.parent !== null) warn(b, "loop", `${b.record.name}'s parents form a loop.`);
		else if (at.kind === "system") {
			b.system = at.uuid;
			placed.add(b.record.uuid);
		}
	}
	for (const b of bodies.values()) {
		const p = b.record.parent;
		if (p !== null && placed.has(b.record.uuid)) bodies.get(p)!.children.push(b.record.uuid);
	}

	// Masses, bottom up.
	const systems = records.filter((r) => r.kind === "system" && r.parent === null).map((r) => r.uuid);
	systems.sort((a, b) => compareNames(byId.get(a)!, byId.get(b)!));
	const order: Uuid[] = [];
	const totalMass = (id: Uuid, depth: number): number => {
		const b = bodies.get(id)!;
		order.push(id);
		b.depth = depth;
		b.derived.mass = si(b.record.mass) ?? 0;
		let total = b.derived.mass;
		for (const c of b.children) total += totalMass(c, depth + 1);
		b.derived.totalMass = total;
		return total;
	};
	for (const s of systems) totalMass(s, 0);
	for (const b of bodies.values()) {
		if (!placed.has(b.record.uuid)) b.derived.mass = si(b.record.mass) ?? 0;
		solvePhysical(b);
	}

	// Orbits, top down: a parent is solved before its children.
	for (const id of order) solveOrbit(bodies.get(id)!);
	// Children nearest first, then by name; done after orbits so their axes are known.
	for (const b of bodies.values()) {
		b.children.sort((x, y) => {
			const ax = bodies.get(x)!.derived.semiMajorAxis ?? -1;
			const ay = bodies.get(y)!.derived.semiMajorAxis ?? -1;
			return ax - ay || compareNames(byId.get(x)!, byId.get(y)!);
		});
	}
	order.length = 0;
	const walk = (id: Uuid) => {
		order.push(id);
		for (const c of bodies.get(id)!.children) walk(c);
	};
	for (const s of systems) walk(s);
	for (const r of records) if (!placed.has(r.uuid)) order.push(r.uuid);

	for (const id of order) solveRest(bodies.get(id)!);
	for (const id of order) checkStability(bodies.get(id)!);

	return { bodies, order, systems, dayLengthMs };

	function solveOrbit(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const parent = r.parent === null ? undefined : bodies.get(r.parent);
		if (!parent || !r.orbit) return;
		const m = dv.totalMass;
		let central: number;
		if (parent.record.kind === "system") {
			const centre = parent.children.filter((c) => !bodies.get(c)!.record.orbit).reduce((s, c) => s + bodies.get(c)!.derived.totalMass, 0);
			if (centre > 0) central = centre;
			else {
				central = parent.derived.totalMass - m;
				if (m > MUTUAL_SHARE * parent.derived.totalMass) {
					warn(b, "mutualOrbit", `${r.name} and its siblings orbit their barycentre mutually; such orbits aren't computed yet.`);
					return;
				}
			}
		} else central = parent.derived.mass;
		dv.centralMass = central;
		const mu = G * (central + m);
		dv.mu = mu > 0 ? mu : null;

		const o = r.orbit;
		if (o.semiMajorAxis) {
			dv.semiMajorAxis = si(o.semiMajorAxis);
			dv.period = dv.mu === null ? null : periodFromAxis(dv.semiMajorAxis!, dv.mu);
		} else if (o.period) {
			dv.period = si(o.period);
			dv.semiMajorAxis = dv.mu === null ? null : axisFromPeriod(dv.period!, dv.mu);
		}
		const a = dv.semiMajorAxis;
		if (o.angularMomentum) {
			const L = si(o.angularMomentum)!;
			dv.orbitalMomentum = L;
			if (a !== null && dv.mu !== null && m > 0) {
				dv.eccentricity = eccentricityFromMomentum(L, m, dv.mu, a);
				if (dv.eccentricity === null) warn(b, "momentumTooLarge", `${r.name}'s orbital angular momentum is more than a circular orbit of that size allows.`);
			}
		} else {
			const e = o.eccentricity ? decimalValue(o.eccentricity) : 0;
			if (!(e >= 0 && e < 1)) {
				warn(b, "orbitInvalid", `${r.name}'s eccentricity must be at least 0 and below 1.`);
				return;
			}
			dv.eccentricity = e;
			if (a !== null && dv.mu !== null) dv.orbitalMomentum = orbitalMomentum(e, m, dv.mu, a);
		}
		const e = dv.eccentricity;
		if (a !== null && e !== null) {
			dv.periapsis = a * (1 - e);
			dv.apoapsis = a * (1 + e);
		}
		if (a !== null && e !== null && dv.period !== null) {
			b.elements = {
				a,
				e,
				period: dv.period,
				inclination: o.inclination ? decimalValue(o.inclination) : 0,
				ascendingNode: o.ascendingNode ? decimalValue(o.ascendingNode) : 0,
				periapsisArgument: o.periapsisArgument ? decimalValue(o.periapsisArgument) : 0,
				meanAnomaly: o.meanAnomaly ? decimalValue(o.meanAnomaly) : 0,
			};
		}
	}

	function solveRest(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const m = dv.mass > 0 ? dv.mass : null;
		const radius = dv.radius;
		const retrograde = r.spin?.retrograde ?? false;
		b.equator = equatorialAxes(b.elements, r.spin?.axialTilt ? decimalValue(r.spin.axialTilt) : 0, r.spin?.tiltDirection ? decimalValue(r.spin.tiltDirection) : 0);
		if (r.spin) {
			const k = r.spin.inertiaFactor ? decimalValue(r.spin.inertiaFactor) : DEFAULT_INERTIA;
			if (r.spin.period) {
				dv.rotationPeriod = si(r.spin.period);
				dv.spinMomentum = spinMomentum(dv.rotationPeriod!, m ?? 0, radius ?? 0, k);
			} else if (r.spin.solarDay) {
				// Without an orbit around its parent, a body's solar day is its sidereal day.
				dv.rotationPeriod = r.orbit ? planets.siderealFromSolar(si(r.spin.solarDay), dv.period, retrograde) : si(r.spin.solarDay);
				dv.spinMomentum = dv.rotationPeriod === null ? null : spinMomentum(dv.rotationPeriod, m ?? 0, radius ?? 0, k);
			} else if (r.spin.angularMomentum) {
				dv.spinMomentum = si(r.spin.angularMomentum);
				dv.rotationPeriod = spinPeriod(dv.spinMomentum!, m ?? 0, radius ?? 0, k);
			}
		}
		const parent = r.parent === null ? undefined : bodies.get(r.parent);
		dv.solarDay = r.spin?.solarDay ? si(r.spin.solarDay) : d.solarDay(dv.rotationPeriod, dv.period, retrograde);
		if (parent) dv.synodicPeriod = d.synodic(dv.period, parent.derived.period);
		dv.surfaceGravity = d.surfaceGravity(m, radius);
		dv.escapeVelocity = d.escapeVelocity(m, radius);
		dv.density = d.density(m, radius);
		dv.habitableZone = d.habitableZone(dv.luminosity);
		const light = starlight(b);
		if (light) {
			dv.insolation = d.insolation(light.L, light.d);
			dv.insolationEarth = dv.insolation === null ? null : dv.insolation / EARTH_INSOLATION;
			if (r.albedo) dv.equilibriumTemperature = d.equilibriumTemperature(light.L, decimalValue(r.albedo), light.d);
		}
		if (parent && parent.record.kind !== "system") {
			dv.hillRadius = d.hillRadius(dv.semiMajorAxis, dv.eccentricity, dv.totalMass, dv.centralMass);
			dv.rocheLimit = d.rocheLimit(parent.derived.radius, parent.derived.density, dv.density);
		} else if (parent) {
			dv.hillRadius = d.hillRadius(dv.semiMajorAxis, dv.eccentricity, dv.totalMass, dv.centralMass);
		}
		if (dv.star) solveStarActivity(b);
		if (dv.planet) solvePlanetSurface(b);
	}

	/** Radius and luminosity, given or modelled, before anything reads them. */
	function solvePhysical(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		if (r.kind === "system") return;
		const kelvin = (q: Parameters<typeof toSI>[0] | undefined, label: string): number | null => {
			const t = si(q);
			if (t !== null && !(t > 0)) {
				warn(b, "belowAbsoluteZero", `${r.name}'s ${label} is at or below absolute zero, so it is left out.`);
				return null;
			}
			return t;
		};
		const m = dv.mass > 0 ? dv.mass : null;
		if (r.kind === "star") {
			const given = { R: si(r.radius), L: si(r.luminosity), T: kelvin(r.temperature, "temperature") };
			if (given.R !== null && given.L !== null && given.T !== null) {
				warn(b, "overdetermined", `${r.name} has a radius, a luminosity and a temperature; any two fix the third, so its temperature is left out.`);
				given.T = null;
			}
			const p = stars.starPhysics(m, given);
			dv.radius = p.R?.value ?? null;
			dv.luminosity = p.L?.value ?? null;
			dv.star = {
				radius: p.R,
				luminosity: p.L,
				temperature: p.T,
				spectralType: null,
				spectralClass: null,
				luminosityClass: null,
				colorName: null,
				color: null,
				bolometricMagnitude: stars.bolometricMagnitude(dv.luminosity),
				mainSequenceLifetime: stars.mainSequenceLifetime(m, dv.luminosity),
				age: si(r.age),
				remainingLifetime: null,
				frostLine: stars.frostLine(dv.luminosity),
				composition: null,
				convectiveTurnover: stars.convectiveTurnover(m),
				rossby: null,
				xrayLuminosity: null,
				uvLuminosity: null,
				magneticField: null,
				massLossRate: null,
				luminosityVariance: r.luminosityVariance ? decimalValue(r.luminosityVariance) : null,
				activityCycle: si(r.activityCycle),
			};
			const st = dv.star;
			const lumClass = stars.luminosityClass(stars.starGravity(m, dv.radius));
			const cls = stars.spectralClass(p.T?.value ?? null);
			st.luminosityClass = lumClass;
			st.spectralClass = cls?.letter ?? null;
			st.spectralType = stars.spectralType(p.T?.value ?? null, lumClass);
			st.colorName = lumClass === "D" ? "White" : (cls?.colorName ?? null);
			st.color = stars.blackbodyColor(p.T?.value ?? null);
			if (st.mainSequenceLifetime !== null && st.age !== null) {
				st.remainingLifetime = st.mainSequenceLifetime - st.age;
				if (st.remainingLifetime < 0 && lumClass === "V") warn(b, "pastMainSequence", `${r.name} is older than its main-sequence lifetime, yet is still on the main sequence.`);
			}
			const c = stars.composition(r.composition);
			if ("error" in c) warn(b, "compositionInvalid", `${r.name}: ${c.error}`);
			else st.composition = c;
			return;
		}
		// Planets, moons and minor bodies.
		const givenR = si(r.radius);
		const cmf = r.coreMassFraction ? decimalValue(r.coreMassFraction) : null;
		if (givenR !== null && cmf !== null) warn(b, "overdetermined", `${r.name} has both a radius and a core mass fraction; either gives the other, so the core mass fraction is left out.`);
		let radius: PlanetDerived["radius"] = givenR === null ? null : { value: givenR, source: "given" };
		let core: PlanetDerived["coreMassFraction"] = null;
		if (givenR !== null) {
			const c = planets.coreMassFraction(m, givenR);
			core = c === null ? null : { value: c, source: "derived" };
		} else if (cmf !== null) {
			core = { value: cmf, source: "given" };
			const R = planets.rockyRadius(m, cmf);
			radius = R === null ? null : { value: R, source: "model" };
		}
		dv.radius = radius?.value ?? null;
		const zones = planets.climateZones(r.spin?.axialTilt ? decimalValue(r.spin.axialTilt) : null);
		dv.planet = {
			radius,
			coreMassFraction: core,
			planetClass: null,
			tropics: zones?.tropics ?? null,
			polarCircles: zones?.polarCircles ?? null,
			surfaceTemperature: null,
			greenhouse: null,
			atmosphere: null,
			moons: [],
		};
	}

	/** A star's activity: given values, or the rotation–activity model. */
	function solveStarActivity(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const st = dv.star!;
		const L = dv.luminosity;
		const T = st.temperature?.value ?? null;
		st.rossby = st.convectiveTurnover !== null && dv.rotationPeriod !== null ? dv.rotationPeriod / st.convectiveTurnover : null;
		const pick = (given: number | null, model: number | null): Sourced | null => (given !== null ? { value: given, source: "given" } : model !== null ? { value: model, source: "model" } : null);
		st.xrayLuminosity = pick(si(r.xrayLuminosity), stars.modelXray(L, st.rossby));
		st.uvLuminosity = pick(si(r.uvLuminosity), stars.modelUv(L, T));
		st.magneticField = pick(si(r.magneticField), stars.modelMagneticField(st.rossby));
		st.massLossRate = pick(si(r.massLossRate), stars.modelMassLoss(st.xrayLuminosity?.value ?? null, dv.radius));
	}

	/** A planet's class, surface temperature, atmosphere and moons, once light and gravity are known. */
	function solvePlanetSurface(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const pl = dv.planet!;
		pl.planetClass = planets.planetClass(dv.mass > 0 ? dv.mass : null, dv.density);
		const Teq = dv.equilibriumTemperature;
		const Ts = si(r.surfaceTemperature);
		if (r.surfaceTemperature && r.greenhouse) warn(b, "overdetermined", `${r.name} has both a surface temperature and a greenhouse factor; either gives the other, so the greenhouse factor is left out.`);
		if (Ts !== null && !(Ts > 0)) warn(b, "belowAbsoluteZero", `${r.name}'s surface temperature is at or below absolute zero, so it is left out.`);
		else if (Ts !== null) {
			pl.surfaceTemperature = { value: Ts, source: "given" };
			if (Teq !== null) pl.greenhouse = { value: Ts / Teq, source: "derived" };
		} else if (r.greenhouse) {
			const g = decimalValue(r.greenhouse);
			pl.greenhouse = { value: g, source: "given" };
			if (Teq !== null && g > 0) pl.surfaceTemperature = { value: g * Teq, source: "derived" };
		}
		if (r.atmosphere) {
			const P = si(r.atmosphere.pressure);
			if (P !== null) {
				pl.atmosphere = planets.atmosphere(r.atmosphere, P, pl.surfaceTemperature?.value ?? Teq, dv.surfaceGravity);
				const t = pl.atmosphere.total;
				if (pl.atmosphere.gases.length > 0 && Math.abs(t - 1) > 1e-4) warn(b, "atmosphereSum", `${r.name}'s gases add up to ${Number((t * 100).toPrecision(6))} %, not 100 %.`);
			}
		}
		for (const c of b.children) {
			const child = bodies.get(c)!;
			if (child.record.kind !== "moon") continue;
			pl.moons.push({ uuid: c, name: child.record.name, major: planets.isMajorMoon(child.derived.mass > 0 ? child.derived.mass : null, child.derived.radius) });
		}
	}

	/** The light falling on a body: the nearest luminous ancestor, at the distance of the link to it. */
	function starlight(b: SolvedBody): { L: number; d: number } | null {
		if (!placed.has(b.record.uuid)) return null;
		let link = b;
		let at = b.record.parent === null ? undefined : bodies.get(b.record.parent);
		while (at) {
			const a = link.derived.semiMajorAxis;
			let L = at.derived.luminosity ?? 0;
			if (at.record.kind === "system") {
				for (const c of at.children) {
					const child = bodies.get(c)!;
					if (!child.record.orbit && child !== link) L += child.derived.luminosity ?? 0;
				}
			}
			if (L > 0) return a === null ? null : { L, d: a };
			link = at;
			at = at.record.parent === null ? undefined : bodies.get(at.record.parent);
		}
		return null;
	}

	function checkStability(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const parent = r.parent === null ? undefined : bodies.get(r.parent);
		if (!parent) return;
		const hill = parent.derived.hillRadius;
		if (hill !== null && dv.apoapsis !== null && dv.apoapsis > hill / 2) {
			warn(b, "unstable", `${r.name} reaches beyond half of ${parent.record.name}'s Hill radius, so its orbit is likely unstable.`, [r.uuid, parent.record.uuid]);
		}
		if (dv.rocheLimit !== null && dv.periapsis !== null && dv.periapsis < dv.rocheLimit) {
			warn(b, "insideRoche", `${r.name} comes inside its Roche limit around ${parent.record.name}, where tides would tear it apart.`, [r.uuid, parent.record.uuid]);
		}
		for (const c of parent.children) {
			if (c <= r.uuid) continue;
			const other = bodies.get(c)!;
			const o = other.derived;
			if (dv.periapsis === null || dv.apoapsis === null || o.periapsis === null || o.apoapsis === null) continue;
			if (dv.periapsis <= o.apoapsis && o.periapsis <= dv.apoapsis) {
				const w: BodyWarning = { code: "orbitsCross", message: `The orbits of ${r.name} and ${other.record.name} cross.`, subjects: [r.uuid, c] };
				b.warnings.push(w);
				other.warnings.push(w);
			}
		}
	}
}

function compareNames(a: BodyRecord, b: BodyRecord): number {
	return a.name < b.name ? -1 : a.name > b.name ? 1 : a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0;
}

/** Seconds from a body's epoch to a (possibly fractional) timeline day. */
export function secondsSince(epochDay: number, day: number, dayLengthMs: number): number {
	return ((day - epochDay) * dayLengthMs) / 1000;
}

/**
 * Where each body of a system is on a day, in the system's frame. Bodies at their parent's centre
 * share its position; bodies whose orbit can't be placed are left out, with their children.
 */
export function positions(s: Solution, system: Uuid, day: number): Map<Uuid, Vec3> {
	const out = new Map<Uuid, Vec3>();
	const visit = (id: Uuid, at: Vec3) => {
		out.set(id, at);
		for (const c of s.bodies.get(id)!.children) {
			const child = s.bodies.get(c)!;
			if (!child.record.orbit) visit(c, at);
			else if (child.elements) {
				const rel = positionAt(child.elements, secondsSince(child.epochDay, day, s.dayLengthMs));
				visit(c, [at[0] + rel[0], at[1] + rel[1], at[2] + rel[2]]);
			}
		}
	};
	if (s.bodies.has(system)) visit(system, [0, 0, 0]);
	return out;
}

/** The orbit of a body as points around its parent's position. */
export function orbitAround(b: SolvedBody, parentAt: Vec3, samples = 96): Vec3[] | null {
	if (!b.elements) return null;
	return orbitPath(b.elements, samples).map((p) => [p[0] + parentAt[0], p[1] + parentAt[1], p[2] + parentAt[2]]);
}

/** The position of one body on a day, through its chain of parents, or null. */
export function positionOf(s: Solution, id: Uuid, day: number): Vec3 | null {
	const b = s.bodies.get(id);
	if (!b || b.system === null && b.record.kind !== "system") return null;
	if (b.record.parent === null) return [0, 0, 0];
	const parentAt = positionOf(s, b.record.parent, day);
	if (!parentAt) return null;
	if (!b.record.orbit) return parentAt;
	if (!b.elements) return null;
	const rel = positionAt(b.elements, secondsSince(b.epochDay, day, s.dayLengthMs));
	return [parentAt[0] + rel[0], parentAt[1] + rel[1], parentAt[2] + rel[2]];
}
