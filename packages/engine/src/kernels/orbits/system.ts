// Solving a set of bodies: docs/astronomy/solving.md.
//
// Pure: takes bodies as stored, gives what follows from them. Times are SI seconds. No
// store, so golden vectors can drive it directly. Each tree is walked from its central body,
// parents before children; within a body the groups solve in order: bulk (or star), orbit shape,
// spin, then light, climate and atmosphere.
import * as bulk from "./bulk.js";
import * as d from "./derived.js";
import * as giants from "./giants.js";
import { bulkGroup, CLIMATE_GROUP, ORBIT_GROUP, partial, spinGroup, type GroupSpec } from "./groups.js";
import { orbitPath, positionAt, type Elements, type Vec3 } from "./kepler.js";
import * as minor from "./minor.js";
import { equatorialAxes } from "./orientation.js";
import * as remnants from "./remnants.js";
import * as stars from "./stars.js";
import { blackbodyColor } from "./colors.js";
import * as ter from "./terrestrial.js";
import type { BodyDerived, BodyDraft, BodyWarning, BulkField, GiantType, Quantity, RemnantType, Severity, Value, ValueId, ValueState } from "./types.js";
import { AU, decimalValue, SOLAR_LUMINOSITY, toSI } from "./units.js";
import { fromAxes, type Axes } from "./vec.js";
import { checkSystem } from "./validate.js";
import { deriveTraits } from "./traits.js";

type Uuid = string;

export interface BodyRecord extends BodyDraft {
	uuid: Uuid;
}

export interface SolvedBody {
	record: BodyRecord;
	/** The central body of its tree, or null when its parents don't lead to one. */
	system: Uuid | null;
	children: Uuid[];
	depth: number;
	derived: BodyDerived;
	/** Full elements when the orbit can be placed: a, e and period all known. */
	elements: Elements | null;
	/** The axes the orbit elements are measured in: the parent's equator (identity for the central body's satellites). */
	frame: Axes;
	/** The orbit's epoch instant, s, which is also the spin epoch (when `primeMeridian` holds). */
	epoch: number;
	/** Equatorial axes in the system's frame: x to the equinox, z along the north pole. */
	equator: Axes;
	/** The body, itself or an ancestor, whose orbit circles the light: its period is the year. */
	link: Uuid | null;
	warnings: BodyWarning[];
}

export interface Solution {
	bodies: Map<Uuid, SolvedBody>;
	/** Bodies in each system depth first, then bodies outside any system. */
	order: Uuid[];
	/** The central bodies, by name. */
	systems: Uuid[];
}

export const IDENTITY: Axes = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
];
const EARTH_FLUX = SOLAR_LUMINOSITY / (4 * Math.PI * AU * AU);
/** Default Bond albedo where none is given. */
export const DEFAULT_ALBEDO = 0.3;

/** A derived number by id, or null. */
export function valueOf(dv: BodyDerived, id: ValueId): number | null {
	return dv.values[id]?.value ?? null;
}

const emptyDerived = (): BodyDerived => ({
	values: {},
	spectralType: null,
	color: null,
	lifeStage: null,
	compositionLabel: null,
	liquidWater: null,
	gases: [],
	gasTotal: 0,
	resonances: [],
	rotationChoices: null,
	traits: [],
	apsides: ["Periapsis", "Apoapsis"],
	decay: null,
	remnantFate: null,
	light: null,
});

/** A group's stored inputs as the solver uses them, dropping extras (defaults first, then the oldest pins) when it has too many. */
export function effectiveInputs<F extends string>(spec: GroupSpec<F>, stored: readonly F[], pinned: readonly F[] = []): { inputs: F[]; dropped: F[]; complete: boolean } {
	const inputs = spec.fields.filter((f) => stored.includes(f));
	const kept = [...inputs];
	const dropped: F[] = [];
	// Too many: drop the first in release order (defaults, then the oldest pin) whose loss leaves
	// a set some valid set contains; failing that, the first, and try again.
	while (!validSubsetOf(spec, kept)) {
		const order = [...kept.filter((f) => !pinned.includes(f)), ...pinned.filter((f) => kept.includes(f))];
		const f = order.find((x) => validSubsetOf(spec, kept.filter((y) => y !== x))) ?? order[0]!;
		kept.splice(kept.indexOf(f), 1);
		dropped.push(f);
	}
	return { inputs: kept, dropped, complete: spec.valid(new Set(kept)) };
}

const validSubsetOf = <F extends string>(spec: GroupSpec<F>, inputs: readonly F[]) => partial(spec, new Set(inputs));

export function solve(records: readonly BodyRecord[]): Solution {
	const byId = new Map(records.map((r) => [r.uuid, r]));
	const si = (q: Quantity | undefined) => (q ? toSI(q) : null);
	const dec = (x: { m: number; e: number } | undefined) => (x ? decimalValue(x) : null);
	const bodies = new Map<Uuid, SolvedBody>();
	for (const r of records) {
		bodies.set(r.uuid, { record: r, system: null, children: [], depth: 0, derived: emptyDerived(), elements: null, frame: IDENTITY, epoch: r.orbit?.epoch ?? 0, equator: IDENTITY, link: null, warnings: [] });
	}
	const warn = (b: SolvedBody, code: BodyWarning["code"], severity: Severity, message: string, field?: string, subjects: Uuid[] = [b.record.uuid]) => b.warnings.push({ code, severity, message, subjects, ...(field ? { field } : {}) });
	const get = (id: Uuid | null) => (id === null ? undefined : bodies.get(id));

	// Trees: which bodies reach a central body through their parents. The others (a loop, a
	// missing parent) are shown but get no physics that needs their parents.
	const placed = new Set<Uuid>();
	for (const b of bodies.values()) {
		const seen: Uuid[] = [];
		let at: BodyRecord | undefined = b.record;
		while (at && at.parent !== null && !seen.includes(at.uuid)) {
			seen.push(at.uuid);
			at = byId.get(at.parent);
		}
		if (!at) warn(b, "parentMissing", "error", `${b.record.name} orbits a body that doesn't exist.`);
		else if (at.parent !== null) warn(b, "loop", "error", `${b.record.name}'s parents form a loop.`);
		else {
			b.system = at.uuid;
			placed.add(b.record.uuid);
		}
	}
	for (const b of bodies.values()) {
		const p = b.record.parent;
		if (p !== null && placed.has(b.record.uuid)) bodies.get(p)!.children.push(b.record.uuid);
	}
	const systems = records.filter((r) => r.parent === null).map((r) => r.uuid);
	systems.sort((a, b) => compareNames(byId.get(a)!, byId.get(b)!));

	const order: Uuid[] = [];
	const walk = (id: Uuid, depth: number) => {
		const b = bodies.get(id)!;
		b.depth = depth;
		order.push(id);
		for (const c of b.children) walk(c, depth + 1);
	};
	for (const s of systems) walk(s, 0);
	for (const id of order) solveBody(bodies.get(id)!);
	for (const r of records) if (!placed.has(r.uuid)) solveBody(bodies.get(r.uuid)!);

	// Totals, bottom up.
	const total = (id: Uuid): number => {
		const b = bodies.get(id)!;
		let m = valueOf(b.derived, "mass") ?? 0;
		for (const c of b.children) m += total(c);
		if (m > 0) b.derived.values.totalMass = { value: m, state: "derived" };
		return m;
	};
	for (const s of systems) total(s);
	// Children nearest first, then by name; done after orbits so their distances are known.
	const distanceOf = (id: Uuid) => {
		const v = bodies.get(id)!.derived.values;
		return v.semiMajorAxis?.value ?? v.innerRadius?.value ?? -1;
	};
	for (const b of bodies.values()) b.children.sort((x, y) => distanceOf(x) - distanceOf(y) || compareNames(byId.get(x)!, byId.get(y)!));
	order.length = 0;
	for (const s of systems) walk(s, 0);
	for (const r of records) if (!placed.has(r.uuid)) order.push(r.uuid);

	const solution: Solution = { bodies, order, systems };
	for (const id of order) deriveTraits(solution, bodies.get(id)!);
	checkSystem(solution);
	return solution;

	function solveBody(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const set = (id: ValueId, value: number | null | undefined, state: ValueState = "derived", model?: number) => {
			if (value === null || value === undefined || !Number.isFinite(value)) return;
			const v: Value = { value, state };
			if (model !== undefined && Number.isFinite(model) && state !== "derived") v.model = model;
			dv.values[id] = v;
		};
		const val = (id: ValueId) => valueOf(dv, id);
		const parent = placed.has(r.uuid) ? get(r.parent) : undefined;
		const root = b.system === null ? undefined : bodies.get(b.system);
		const age = si(root?.record.age);
		if (age !== null) set("age", age, b.system === r.uuid ? "pinned" : "derived");
		const pname = parent?.record.name;
		dv.apsides = apsisNames(parent);

		// Bulk.
		const spec = bulkGroup(r.class, r.subtype);
		const stored = (spec.fields as BulkField[]).filter((f) => r.bulk?.[f] !== undefined);
		const eff = effectiveInputs(spec, stored, r.bulk?.pinned ?? []);
		if (eff.dropped.length) warn(b, "groupOverdetermined", "warning", `${r.name} has more physical values pinned than it takes; ${eff.dropped.join(", ")} ${eff.dropped.length === 1 ? "is" : "are"} left out.`, `bulk.${eff.dropped[0]}`);
		if (!eff.complete && r.class !== "belt" && r.class !== "minor") warn(b, "groupIncomplete", "error", `${r.name} needs more physical values pinned to be solved.`, "bulk");
		const inputs: bulk.BulkInputs = {};
		for (const f of eff.inputs) {
			if (f === "spectralType") inputs.spectralType = r.bulk!.spectralType!;
			else {
				const raw = r.bulk![f]!;
				const v = typeof raw === "object" && "unit" in raw ? si(raw as Quantity) : dec(raw as { m: number; e: number });
				if (v !== null) inputs[f] = v;
			}
		}
		const stateOf = (f: BulkField): ValueState => (eff.inputs.includes(f) ? ((r.bulk?.pinned ?? []).includes(f) ? "pinned" : "default") : "derived");
		const putBulk = (res: bulk.BulkResult) => {
			if (res.error) warn(b, res.error.field === "coreMassFraction" || res.error.field === "waterFraction" ? "impossibleComposition" : "noSolution", "error", `${r.name}: ${res.error.message}`, `bulk.${res.error.field}`);
			set("mass", res.mass, stateOf("mass"));
			set("radius", res.radius, stateOf("radius"), res.models.radius);
			if (res.luminosity !== undefined) set("luminosity", res.luminosity, stateOf("luminosity"), res.models.luminosity);
			if (res.temperature !== undefined) set("temperature", res.temperature, stateOf("temperature"));
			if (res.coreMassFraction !== undefined) set("coreMassFraction", res.coreMassFraction, stateOf("coreMassFraction"));
			if (res.waterFraction !== undefined) set("waterFraction", res.waterFraction, r.bulk?.waterFraction !== undefined ? stateOf("waterFraction") : "default");
			const m = res.mass, R = res.radius;
			if (r.subtype !== "blackHole") {
				set("density", d.density(m, R), stateOf("density"));
				set("surfaceGravity", d.surfaceGravity(m, R), stateOf("gravity"));
				set("escapeVelocity", d.escapeVelocity(m, R), stateOf("escapeVelocity"));
			}
		};
		switch (r.class) {
			case "star":
				putBulk(bulk.starBulk(inputs));
				break;
			case "remnant": {
				const m = inputs.mass ?? null;
				let cooling = si(r.coolingAge);
				if (r.subtype === "whiteDwarf") {
					if (cooling === null && age !== null) {
						const mi = remnants.progenitorMass(m);
						const life = mi === null ? null : stars.mainSequenceLifetime(mi, stars.modelLuminosity(mi));
						if (life !== null && age > life) cooling = age - life;
					}
					set("coolingAge", cooling, r.coolingAge ? "pinned" : "derived");
				}
				const res = bulk.remnantBulk(r.subtype as RemnantType | undefined, inputs, cooling);
				putBulk(res);
				if (r.subtype === "blackHole" || r.subtype === "neutronStar") solveAccretion(b, res);
				break;
			}
			case "giant":
				putBulk(bulk.giantBulk(r.subtype as GiantType | undefined, inputs));
				break;
			case "terrestrial":
				putBulk(bulk.terrestrialBulk(inputs));
				break;
			case "minor": {
				const ax = r.axes ? [si(r.axes.a), si(r.axes.b), si(r.axes.c)] : null;
				let meanRadius: number | null = null;
				if (ax && ax.every((x) => x !== null && x > 0)) {
					const [a, bb, c] = ax as number[];
					const t = minor.triaxial(a!, bb!, c!);
					meanRadius = t.meanRadius;
					set("axisA", a, "pinned");
					set("axisB", bb, "pinned");
					set("axisC", c, "pinned");
					set("volume", t.volume);
					if (!(a! >= bb! && bb! >= c!)) warn(b, "noSolution", "error", `${r.name}'s semi-axes must run a ≥ b ≥ c.`, "axes");
				}
				const res = bulk.minorBulk(inputs, meanRadius, minor.MINOR_DENSITY[r.material ?? (r.subtype === "comet" ? "comet" : "stony")]);
				putBulk(res);
				if (res.densityDefault && dv.values.density) dv.values.density.state = "default";
				break;
			}
			case "belt":
				solveBelt(b);
				break;
		}
		if (r.class === "belt") return;

		// Orbit shape.
		if (parent && r.orbit) solveOrbit(b, parent);
		else if (parent && !r.orbit) warn(b, "groupIncomplete", "error", `${r.name} orbits ${pname} but has no orbit.`, "orbit");

		// Spin.
		solveSpin(b, parent);

		// Light.
		const light = lightOf(b);
		if (light) {
			dv.light = light.light.record.uuid;
			b.link = light.link.record.uuid;
			const L = valueOf(light.light.derived, "luminosity")!;
			const a = valueOf(light.link.derived, "semiMajorAxis");
			const e = valueOf(light.link.derived, "eccentricity") ?? 0;
			const S = d.flux(L, a, e);
			set("flux", S);
			if (S !== null) set("fluxEarth", S / EARTH_FLUX);
			if (r.class !== "star" && r.class !== "remnant") {
				const A = dec(r.albedo) ?? DEFAULT_ALBEDO;
				set("albedo", A, r.albedo ? "pinned" : "default");
				const pressure = si(r.atmosphere?.pressure) ?? 0;
				const locked = r.spin?.mode === "locked";
				const airless = r.class === "minor" || (r.class === "terrestrial" && !(pressure > 0));
				set("equilibriumTemperature", d.equilibriumTemperature(S, A, locked && airless ? 2 : 4));
			}
			if (r.subtype === "comet") set("activityDistance", minor.cometActivityDistance(L));
		}

		// Class details that need light, rotation and the orbit.
		if (r.class === "star") solveStar(b);
		else if (r.class === "remnant") solveRemnant(b);
		else if (r.class === "giant") solveGiant(b);
		else if (r.class === "terrestrial") solveTerrestrial(b, parent);
		else if (r.class === "minor") {
			set("spinLimit", minor.spinLimit(val("density")));
			if (parent) solveTides(b, parent);
		}

		// Shape and spin.
		const m = val("mass"), R = val("radius"), P = val("rotationPeriod");
		set("equatorialVelocity", d.equatorialVelocity(R, P));
		if (r.class === "giant" || r.class === "terrestrial") {
			const cmf = val("coreMassFraction");
			const kModel = r.class === "giant" ? giants.giantInertia(r.subtype as GiantType | undefined) : ter.terrestrialInertia(cmf);
			const k = dec(r.inertiaFactor) ?? kModel;
			set("inertiaFactor", k, r.inertiaFactor ? "pinned" : "derived", kModel);
			const f = giants.flattening(m, R, P, k);
			set("flattening", f);
			if (f !== null && R !== null) {
				set("equatorialRadius", R * (1 + f / 3));
				set("polarRadius", R * (1 - (2 * f) / 3));
			}
			set("spinMomentum", d.spinMomentum(k, m, R, P));
		}
		set("synchronousOrbit", d.synchronousOrbit(m, P));

		// Orbit around the parent.
		if (parent) {
			const M = valueOf(parent.derived, "mass");
			const a = val("semiMajorAxis"), e = val("eccentricity");
			set("orbitalMomentum", d.orbitalMomentum(m, M, a, e));
			set("hillRadius", d.hillRadius(a, e, m, M));
			set("barycenterOffset", d.barycenterOffset(a, m, M));
			const rigid = r.class === "terrestrial" || r.class === "remnant";
			set("rocheLimit", d.rocheLimit(valueOf(parent.derived, "radius"), valueOf(parent.derived, "density"), val("density"), rigid));
			set("synodicPeriod", d.synodic(val("period"), valueOf(parent.derived, "period")));
			if (a !== null && m !== null && M !== null) set("stableSatelliteLimit", d.stableSatelliteLimit(a * Math.cbrt(m / (3 * M)), e ?? 0, 0, false));
		}
	}

	function solveOrbit(b: SolvedBody, parent: SolvedBody): void {
		const r = b.record;
		const o = r.orbit!;
		const dv = b.derived;
		const set = (id: ValueId, value: number | null | undefined, state: ValueState = "derived") => {
			if (value !== null && value !== undefined && Number.isFinite(value)) dv.values[id] = { value, state };
		};
		const M = valueOf(parent.derived, "mass");
		const m = valueOf(dv, "mass") ?? 0;
		const mu = M !== null && M > 0 ? 6.6743e-11 * (M + m) : null;
		const stored = ORBIT_GROUP.fields.filter((f) => o[f] !== undefined);
		const eff = effectiveInputs(ORBIT_GROUP, stored, o.pinned ?? []);
		if (eff.dropped.length) warn(b, "groupOverdetermined", "warning", `${r.name}'s orbit has more than two of its shape pinned; ${eff.dropped.join(", ")} ${eff.dropped.length === 1 ? "is" : "are"} left out.`, `orbit.${eff.dropped[0]}`);
		const x: d.OrbitInputs = {};
		for (const f of eff.inputs) x[f] = f === "eccentricity" ? dec(o.eccentricity)! : si(o[f] as Quantity)!;
		if (!eff.complete) {
			if (x.eccentricity === undefined && (x.semiMajorAxis !== undefined || x.period !== undefined)) {
				x.eccentricity = 0;
				warn(b, "groupIncomplete", "warning", `${r.name}'s orbit has only one of its shape pinned; it is taken as circular.`, "orbit");
			} else warn(b, "groupIncomplete", "error", `${r.name}'s orbit needs two of semi-major axis, period, eccentricity, periapsis and apoapsis.`, "orbit");
		}
		if (x.period !== undefined && mu === null && x.semiMajorAxis === undefined) warn(b, "noSolution", "error", `${r.name}'s distance can't follow from its period: ${parent.record.name} has no mass.`, "orbit.period");
		const shape = d.orbitShape(x, mu);
		if ("error" in shape) {
			warn(b, "noSolution", "error", `${r.name}: ${shape.error}`, `orbit.${shape.field}`);
			return;
		}
		const stateOf = (f: keyof d.OrbitShape): ValueState => (eff.inputs.includes(f) ? ((o.pinned ?? []).includes(f) ? "pinned" : "default") : "derived");
		set("semiMajorAxis", shape.semiMajorAxis, stateOf("semiMajorAxis"));
		set("period", shape.period, stateOf("period"));
		set("eccentricity", shape.eccentricity, x.eccentricity === 0 && !eff.complete ? "default" : stateOf("eccentricity"));
		set("periapsis", shape.periapsis, stateOf("periapsis"));
		set("apoapsis", shape.apoapsis, stateOf("apoapsis"));
		const angle = (id: ValueId, v: { m: number; e: number } | undefined) => set(id, v ? decimalValue(v) : 0, v ? "pinned" : "default");
		angle("inclination", o.inclination);
		angle("ascendingNode", o.ascendingNode);
		angle("periapsisArgument", o.periapsisArgument);
		angle("meanAnomaly", o.meanAnomaly);
		b.frame = parent.equator;
		if (shape.semiMajorAxis !== null && shape.eccentricity !== null && shape.period !== null) {
			b.elements = {
				a: shape.semiMajorAxis,
				e: shape.eccentricity,
				period: shape.period,
				inclination: valueOf(dv, "inclination")!,
				ascendingNode: valueOf(dv, "ascendingNode")!,
				periapsisArgument: valueOf(dv, "periapsisArgument")!,
				meanAnomaly: valueOf(dv, "meanAnomaly")!,
			};
		}
	}

	function solveSpin(b: SolvedBody, parent: SolvedBody | undefined): void {
		const r = b.record;
		const s = r.spin;
		const dv = b.derived;
		const set = (id: ValueId, value: number | null | undefined, state: ValueState = "derived") => {
			if (value !== null && value !== undefined && Number.isFinite(value)) dv.values[id] = { value, state };
		};
		// The central body's equator is the system's reference plane, so it has no tilt.
		const given = parent ? s?.axialTilt : undefined;
		const tilt = given ? decimalValue(given) : 0;
		if (given && !(tilt >= 0 && tilt <= 180)) warn(b, "noSolution", "error", `${r.name}'s axial tilt must be from 0° to 180°.`, "spin.axialTilt");
		set("axialTilt", tilt, given ? "pinned" : "default");
		const zones = ter.climateZones(tilt);
		if (zones && (r.class === "terrestrial" || r.class === "giant")) {
			set("tropics", zones.tropics);
			set("polarCircles", zones.polarCircles);
		}
		// The equator: the central body's is the system's reference plane.
		b.equator = parent && b.elements ? rotateAxes(b.frame, equatorialAxes(b.elements, tilt, s?.tiltDirection ? decimalValue(s.tiltDirection) : 0)) : parent ? parent.equator : IDENTITY;
		if (!s) return;
		const retrograde = tilt > 90;
		const own = valueOf(dv, "period");
		const link = linkOf(b);
		const year = link ? valueOf(link.derived, "period") : null;
		const mode = s.mode ?? "free";
		let P: number | null = null;
		if (mode !== "free") {
			const { p, q } = mode === "locked" ? { p: 1, q: 1 } : (s.resonance ?? { p: 1, q: 1 });
			if (own === null) warn(b, "noSolution", "error", `${r.name} can't be ${mode === "locked" ? "tidally locked" : "in a spin–orbit resonance"} without an orbit.`, "spin.mode");
			else P = (q / p) * own;
			if (s.period || s.solarDay) warn(b, "groupOverdetermined", "warning", `${r.name}'s rotation follows its orbit, so its ${s.period ? "rotation period" : "solar day"} is left out.`, "spin");
			set("rotationPeriod", P);
		} else {
			const spec = spinGroup(mode);
			const stored = spec.fields.filter((f) => s[f] !== undefined);
			const eff = effectiveInputs(spec, stored, s.pinned ?? []);
			if (eff.dropped.length) warn(b, "groupOverdetermined", "warning", `${r.name} has both a rotation period and a solar day; the ${eff.dropped[0] === "period" ? "rotation period" : "solar day"} is left out.`, `spin.${eff.dropped[0]}`);
			const state = (f: "period" | "solarDay"): ValueState => ((s.pinned ?? []).includes(f) ? "pinned" : "default");
			if (eff.inputs[0] === "period") {
				P = si(s.period);
				set("rotationPeriod", P, state("period"));
			} else if (eff.inputs[0] === "solarDay") {
				const Ts = si(s.solarDay)!;
				// Only a prograde solar day longer than the year has a slow solution; elsewhere a
				// stored slowBranch says nothing.
				const two = !retrograde && year !== null && Ts > year;
				if (two) dv.rotationChoices = { fast: d.rotationFromSolarDay(Ts, year, false, false) as number, slow: d.rotationFromSolarDay(Ts, year, false, true) as number };
				const res = d.rotationFromSolarDay(Ts, year, retrograde, two && (s.slowBranch ?? false));
				if (typeof res === "number") P = res;
				else warn(b, "noSolution", "error", `${r.name}: ${res.error}`, "spin.solarDay");
				set("rotationPeriod", P);
				set("solarDay", Ts, state("solarDay"));
				return;
			}
		}
		if (P !== null && dv.values.solarDay === undefined) set("solarDay", d.solarDay(P, year, retrograde));
	}

	function solveAccretion(b: SolvedBody, res: bulk.BulkResult): void {
		const r = b.record;
		const dv = b.derived;
		const m = res.mass;
		const spin = r.blackHoleSpin ? decimalValue(r.blackHoleSpin) : 0;
		if (r.subtype === "blackHole") {
			if (!(spin >= 0 && spin < 1)) warn(b, "noSolution", "error", `${r.name}'s spin must be at least 0 and below 1.`, "blackHoleSpin");
			const put = (id: ValueId, v: number | null, state: ValueState = "derived") => v !== null && (dv.values[id] = { value: v, state });
			put("blackHoleSpin", spin, r.blackHoleSpin ? "pinned" : "default");
			put("eventHorizon", remnants.eventHorizon(m, spin));
			put("photonSphere", remnants.photonSphere(m, spin));
			put("isco", remnants.isco(m, spin));
		}
		if (r.subtype === "neutronStar" && r.magneticField) dv.values.magneticField = { value: si(r.magneticField)!, state: "pinned" };
		if (!r.accretion) return;
		const rate = si(r.accretion.rate);
		const effModel = r.subtype === "blackHole" ? remnants.accretionEfficiency(Math.min(spin, 0.9999)) : m !== null && res.radius ? (6.6743e-11 * m) / (res.radius * 299_792_458 ** 2) : null;
		const eta = r.accretion.efficiency ? decimalValue(r.accretion.efficiency) : effModel;
		if (rate !== null) dv.values.accretionRate = { value: rate, state: "pinned" };
		if (eta !== null) dv.values.accretionEfficiency = { value: eta, state: r.accretion.efficiency ? "pinned" : "derived" };
		const L = remnants.accretionLuminosity(rate, eta);
		if (L !== null && r.bulk?.luminosity === undefined) dv.values.luminosity = { value: (valueOf(dv, "luminosity") ?? 0) + L, state: "derived" };
	}

	function solveStar(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const set = (id: ValueId, value: number | null | undefined, state: ValueState = "derived") => {
			if (value !== null && value !== undefined && Number.isFinite(value)) dv.values[id] = { value, state };
		};
		const m = valueOf(dv, "mass"), L = valueOf(dv, "luminosity"), T = valueOf(dv, "temperature");
		const life = stars.mainSequenceLifetime(m, L);
		set("mainSequenceLifetime", life);
		const age = valueOf(dv, "age");
		dv.lifeStage = stars.lifeStage(age, life);
		if (dv.lifeStage === "ended" && m !== null) dv.remnantFate = stars.remnantFate(m);
		const cls = stars.spectralClass(T);
		dv.spectralType = cls === null ? null : `${cls} ${dv.lifeStage === "giantBranch" || dv.lifeStage === "ended" ? "III" : "V"}`;
		dv.color = blackbodyColor(T);
		if (L !== null) set("bolometricMagnitude", 4.74 - 2.5 * Math.log10(L / SOLAR_LUMINOSITY));
		lightValues(b);
		const feh = r.metallicity ? decimalValue(r.metallicity) : 0;
		set("metallicity", feh, r.metallicity ? "pinned" : "default");
		const c = stars.compositionOf(feh);
		set("hydrogen", c.hydrogen);
		set("helium", c.helium);
		set("metals", c.metals);
		if (r.variability) set("variability", decimalValue(r.variability), "pinned");
		if (r.activityCycle?.period) set("activityPeriod", si(r.activityCycle.period), "pinned");
		if (r.activityCycle?.amplitude) set("activityAmplitude", decimalValue(r.activityCycle.amplitude), "pinned");
	}

	function solveRemnant(b: SolvedBody): void {
		const dv = b.derived;
		const T = valueOf(dv, "temperature");
		if (b.record.subtype === "whiteDwarf" && T !== null) dv.spectralType = `D${(50_400 / T).toFixed(1)}`;
		dv.color = blackbodyColor(T);
		lightValues(b, false);
	}

	/** The habitable zone and, for stars and brown dwarfs, the frost line of a luminous body. */
	function lightValues(b: SolvedBody, frostLine = true): void {
		const dv = b.derived;
		const L = valueOf(dv, "luminosity"), T = valueOf(dv, "temperature");
		const hz = stars.habitableZone(L, T);
		if (hz) {
			dv.values.habitableZoneInner = { value: hz.inner, state: "derived" };
			dv.values.habitableZoneOuter = { value: hz.outer, state: "derived" };
		}
		const frost = frostLine ? stars.frostLine(L) : null;
		if (frost !== null) dv.values.frostLine = { value: frost, state: "derived" };
	}

	function solveGiant(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const set = (id: ValueId, value: number | null | undefined, state: ValueState = "derived", model?: number) => {
			if (value === null || value === undefined || !Number.isFinite(value)) return;
			dv.values[id] = model === undefined || state === "derived" ? { value, state } : { value, state, model };
		};
		const m = valueOf(dv, "mass"), R = valueOf(dv, "radius");
		const age = valueOf(dv, "age");
		const model = r.subtype === "iceGiant" ? null : giants.internalHeat(m, age);
		const given = si(r.internalHeat);
		const Lint = given ?? model;
		set("internalHeat", Lint, given !== null ? "pinned" : "derived", model ?? undefined);
		const Tint = giants.internalTemperature(Lint, R);
		set("internalTemperature", Tint);
		set("temperature", giants.effectiveTemperature(valueOf(dv, "equilibriumTemperature"), Tint));
		if (r.coreMass) set("coreMass", si(r.coreMass), "pinned");
		if (r.magneticField) set("magneticField", si(r.magneticField), "pinned");
		if (r.subtype === "brownDwarf") {
			// Brown dwarfs glow by their internal heat.
			if (Lint !== null) set("luminosity", Lint);
			const T = valueOf(dv, "temperature");
			const cls = stars.spectralClass(T);
			dv.spectralType = cls;
			dv.color = blackbodyColor(T);
			lightValues(b);
		}
		const gases = r.atmosphere?.gases?.length ? r.atmosphere.gases.map((g) => ({ gas: g.gas, fraction: decimalValue(g.fraction), molarMass: g.molarMass ? decimalValue(g.molarMass) / 1000 : (ter.GASES[g.gas]?.molarMass ?? null) })) : ter.GIANT_ATMOSPHERE.map((g) => ({ ...g, molarMass: ter.GASES[g.gas]!.molarMass }));
		dv.gases = gases.map((g) => ({ gas: g.gas, label: ter.GASES[g.gas]?.label ?? g.gas, fraction: g.fraction, partialPressure: null, retained: null }));
		dv.gasTotal = gases.reduce((s, g) => s + g.fraction, 0);
		set("meanMolarMass", ter.meanMolarMass(gases));
	}

	function solveTerrestrial(b: SolvedBody, parent: SolvedBody | undefined): void {
		const r = b.record;
		const dv = b.derived;
		const set = (id: ValueId, value: number | null | undefined, state: ValueState = "derived", model?: number) => {
			if (value === null || value === undefined || !Number.isFinite(value)) return;
			dv.values[id] = model === undefined || state === "derived" ? { value, state } : { value, state, model };
		};
		const Teq = valueOf(dv, "equilibriumTemperature");
		// Greenhouse group; without one, τ = 0 (airless).
		const c = r.climate ?? {};
		const stored = CLIMATE_GROUP.fields.filter((f) => c[f] !== undefined);
		const eff = effectiveInputs(CLIMATE_GROUP, stored, c.pinned ?? []);
		if (eff.dropped.length) warn(b, "groupOverdetermined", "warning", `${r.name} has more than one of its greenhouse pinned; ${eff.dropped.join(", ")} ${eff.dropped.length === 1 ? "is" : "are"} left out.`, `climate.${eff.dropped[0]}`);
		const field = eff.inputs[0];
		const input: Parameters<typeof ter.greenhouse>[0] = {};
		if (field === "surfaceTemperature") input.surfaceTemperature = si(c.surfaceTemperature)!;
		else if (field === "opticalDepth") input.opticalDepth = decimalValue(c.opticalDepth!);
		else if (field === "warming") input.warming = decimalValue(c.warming!);
		else if (field === "greenhouseFactor") input.greenhouseFactor = decimalValue(c.greenhouseFactor!);
		else input.opticalDepth = 0;
		const gh = ter.greenhouse(input, Teq);
		const st = (f: string): ValueState => (f === field ? ((c.pinned ?? []).includes(f as never) ? "pinned" : "default") : field === undefined && f === "opticalDepth" ? "default" : "derived");
		let Ts: number | null = null;
		if ("error" in gh) warn(b, "noSolution", "error", `${r.name}: ${gh.error}`, `climate.${field ?? "opticalDepth"}`);
		else {
			set("opticalDepth", gh.opticalDepth, st("opticalDepth"));
			set("surfaceTemperature", gh.surfaceTemperature, st("surfaceTemperature"));
			set("greenhouseWarming", gh.warming, st("warming"));
			set("greenhouseFactor", gh.greenhouseFactor, st("greenhouseFactor"));
			Ts = gh.surfaceTemperature;
		}
		// Atmosphere.
		const P = si(r.atmosphere?.pressure) ?? 0;
		set("pressure", P, r.atmosphere?.pressure ? "pinned" : "default");
		const gases = (r.atmosphere?.gases ?? []).map((g) => ({ gas: g.gas, fraction: decimalValue(g.fraction), molarMass: g.molarMass ? decimalValue(g.molarMass) / 1000 : (ter.GASES[g.gas]?.molarMass ?? null) }));
		const mu = ter.meanMolarMass(gases);
		set("meanMolarMass", mu);
		const exoModel = Ts !== null ? 2 * Ts : null;
		const exo = si(r.atmosphere?.exobaseTemperature) ?? exoModel;
		set("exobaseTemperature", exo, r.atmosphere?.exobaseTemperature ? "pinned" : "derived", exoModel ?? undefined);
		const vEsc = valueOf(dv, "escapeVelocity");
		dv.gases = gases.map((g) => ({ gas: g.gas, label: ter.GASES[g.gas]?.label ?? g.gas, fraction: g.fraction, partialPressure: g.fraction * P, retained: P > 0 ? ter.retained(g.molarMass, exo, vEsc) : null }));
		dv.gasTotal = gases.reduce((s, g) => s + g.fraction, 0);
		if (P > 0) {
			set("airDensity", ter.airDensity(P, mu, Ts));
			set("scaleHeight", ter.scaleHeight(mu, Ts, valueOf(dv, "surfaceGravity")));
			set("boilingPoint", ter.boilingPoint(P));
		}
		dv.liquidWater = ter.liquidWater(P, Ts);
		if (r.oceanCoverage) set("oceanCoverage", decimalValue(r.oceanCoverage), "pinned");
		if (r.magneticField) set("magneticField", si(r.magneticField), "pinned");
		const W = valueOf(dv, "waterFraction") ?? 0;
		dv.compositionLabel = ter.compositionLabel(valueOf(dv, "coreMassFraction"), W, Ts, dv.liquidWater);
		if (parent) solveTides(b, parent);
	}

	/** Tidal heating of a satellite on an eccentric orbit. */
	function solveTides(b: SolvedBody, parent: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const k2Q = r.tidalResponse ? decimalValue(r.tidalResponse) : ter.DEFAULT_TIDAL_RESPONSE;
		dv.values.tidalResponse = { value: k2Q, state: r.tidalResponse ? "pinned" : "default" };
		const R = valueOf(dv, "radius");
		const E = ter.tidalHeating(k2Q, valueOf(parent.derived, "mass"), R, valueOf(dv, "semiMajorAxis"), valueOf(dv, "eccentricity"), valueOf(dv, "period"));
		if (E !== null && R !== null) {
			dv.values.tidalHeating = { value: E, state: "derived" };
			dv.values.tidalFlux = { value: E / (4 * Math.PI * R * R), state: "derived" };
		}
	}

	function solveBelt(b: SolvedBody): void {
		const r = b.record;
		const dv = b.derived;
		const belt = r.belt;
		const parent = get(r.parent);
		if (!belt) return;
		const inner = si(belt.innerRadius)!, outer = si(belt.outerRadius)!, m = si(belt.mass)!;
		dv.values.innerRadius = { value: inner, state: "pinned" };
		dv.values.outerRadius = { value: outer, state: "pinned" };
		dv.values.mass = { value: m, state: "pinned" };
		if (!(outer > inner)) warn(b, "noSolution", "error", `${r.name}'s outer radius must be beyond its inner radius.`, "belt.outerRadius");
		if (belt.thickness) dv.values.thickness = { value: si(belt.thickness)!, state: "pinned" };
		dv.values.inclination = { value: belt.inclination ? decimalValue(belt.inclination) : 0, state: belt.inclination ? "pinned" : "default" };
		const sigma = minor.surfaceDensity(m, inner, outer);
		if (sigma !== null) dv.values.surfaceDensity = { value: sigma, state: "derived" };
		dv.values.density = { value: minor.BELT_DENSITY[belt.composition], state: "default" };
		const M = parent ? valueOf(parent.derived, "mass") : null;
		const mu = M !== null && M > 0 ? 6.6743e-11 * M : null;
		const ti = d.periodFromAxis(inner, mu), to = d.periodFromAxis(outer, mu);
		if (ti !== null) dv.values.innerPeriod = { value: ti, state: "derived" };
		if (to !== null) dv.values.outerPeriod = { value: to, state: "derived" };
		if (parent) {
			const roche = d.rocheLimit(valueOf(parent.derived, "radius"), valueOf(parent.derived, "density"), minor.BELT_DENSITY[belt.composition], false);
			if (roche !== null) dv.values.rocheLimit = { value: roche, state: "derived" };
			b.frame = parent.equator;
			b.equator = parent.equator;
		}
	}

	/** The nearest luminous ancestor, and the body in the chain that orbits it. */
	function lightOf(b: SolvedBody): { light: SolvedBody; link: SolvedBody } | null {
		if (!placed.has(b.record.uuid)) return null;
		let link = b;
		let at = get(b.record.parent);
		while (at) {
			if ((valueOf(at.derived, "luminosity") ?? 0) > 0) return { light: at, link };
			link = at;
			at = get(at.record.parent);
		}
		return null;
	}

	/** The body whose orbit around the light is the year: itself or an ancestor. */
	function linkOf(b: SolvedBody): SolvedBody | null {
		return lightOf(b)?.link ?? null;
	}

	function apsisNames(parent: SolvedBody | undefined): [string, string] {
		if (!parent) return ["Periapsis", "Apoapsis"];
		const n = parent.record.name;
		if (n === "Sun") return ["Perihelion", "Aphelion"];
		if (n === "Earth") return ["Perigee", "Apogee"];
		if (n === "Jupiter") return ["Perijove", "Apojove"];
		if (parent.record.class === "star") return ["Periastron", "Apastron"];
		return ["Periapsis", "Apoapsis"];
	}
}

/** Axes given in a frame, back in the system's frame. */
function rotateAxes(frame: Axes, axes: Axes): Axes {
	return [fromAxes(frame, axes[0]), fromAxes(frame, axes[1]), fromAxes(frame, axes[2])];
}

function compareNames(a: BodyRecord, b: BodyRecord): number {
	return a.name < b.name ? -1 : a.name > b.name ? 1 : a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0;
}

/** Seconds from a body's epoch to an instant (possibly fractional). */
export function secondsSince(epoch: number, t: number): number {
	return t - epoch;
}

/** A body's offset from its parent at an instant, in the system's frame, or null when its orbit can't be placed. */
function offsetAt(b: SolvedBody, t: number): Vec3 | null {
	if (!b.elements) return null;
	return fromAxes(b.frame, positionAt(b.elements, secondsSince(b.epoch, t)));
}

/**
 * Where each body of a system is at an instant, in the system's frame. Bodies whose orbit can't be
 * placed are left out, with their children; belts sit at their parent's center.
 */
export function positions(s: Solution, system: Uuid, t: number): Map<Uuid, Vec3> {
	const out = new Map<Uuid, Vec3>();
	const visit = (id: Uuid, at: Vec3) => {
		out.set(id, at);
		for (const c of s.bodies.get(id)!.children) {
			const child = s.bodies.get(c)!;
			if (child.record.class === "belt") {
				out.set(c, at);
				continue;
			}
			const rel = offsetAt(child, t);
			if (rel) visit(c, [at[0] + rel[0], at[1] + rel[1], at[2] + rel[2]]);
		}
	};
	if (s.bodies.has(system)) visit(system, [0, 0, 0]);
	return out;
}

/** The orbit of a body as points around its parent's position; given `t`, run through its place then (orbitPath). */
export function orbitAround(b: SolvedBody, parentAt: Vec3, t?: number, samples = 96): Vec3[] | null {
	if (!b.elements) return null;
	return orbitPath(b.elements, samples, t === undefined ? undefined : secondsSince(b.epoch, t)).map((p) => {
		const q = fromAxes(b.frame, p);
		return [q[0] + parentAt[0], q[1] + parentAt[1], q[2] + parentAt[2]];
	});
}

/** The position of one body at an instant, through its chain of parents, or null. */
export function positionOf(s: Solution, id: Uuid, t: number): Vec3 | null {
	const b = s.bodies.get(id);
	if (!b || b.system === null) return null;
	if (b.record.parent === null) return [0, 0, 0];
	const parentAt = positionOf(s, b.record.parent, t);
	if (!parentAt) return null;
	if (b.record.class === "belt") return parentAt;
	const rel = offsetAt(b, t);
	return rel ? [parentAt[0] + rel[0], parentAt[1] + rel[1], parentAt[2] + rel[2]] : null;
}
