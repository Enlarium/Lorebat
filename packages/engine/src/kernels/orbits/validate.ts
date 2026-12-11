// Validation: docs/astronomy/physics/validation.md.
//
// Three tiers. Errors mean the single-center model breaks; they are shown, never block saving.
// Warnings flag unstable or implausible setups; hints only suggest. Artificial bodies and bodies
// with the handwave flag get no warnings or hints. Runs after every body is solved.
import * as d from "./derived.js";
import { GIANT_MASS_RANGE } from "./giants.js";
import { RESONANCES, roundingRadius, RUBBLE_PILE_RADIUS } from "./minor.js";
import { REMNANT_MASS_RANGE } from "./remnants.js";
import { STAR_MASS_RANGE } from "./stars.js";
import { valueOf, type Solution, type SolvedBody } from "./system.js";
import type { BodyWarning, BodyWarningCode, GiantType, RemnantType, Severity } from "./types.js";
import { EARTH_MASS, SOLAR_MASS } from "./units.js";

type Uuid = string;

/** The fraction a pinned value may stray from its model before it is flagged. */
export const PINNED_TOLERANCE = 0.25;
/** Neighbours closer than this many mutual Hill radii tend to destabilize. */
export const CROWDED_HILL = 10;

/** The k₂/Q a parent's tides act with, when none is given. */
function parentTidalResponse(p: SolvedBody): number {
	const given = valueOf(p.derived, "tidalResponse");
	if (given !== null && p.record.tidalResponse) return given;
	return p.record.class === "terrestrial" ? 0.02 : p.record.class === "star" ? 1e-6 : 1e-5;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

export function checkSystem(s: Solution): void {
	const get = (id: Uuid | null) => (id === null ? undefined : s.bodies.get(id));
	for (const id of s.order) {
		const b = s.bodies.get(id)!;
		if (b.system === null) continue;
		const r = b.record;
		const v = (id2: Parameters<typeof valueOf>[1]) => valueOf(b.derived, id2);
		const quiet = r.handwave === true || r.origin === "artificial";
		const add = (code: BodyWarningCode, severity: Severity, message: string, field?: string, subjects: Uuid[] = [r.uuid]) => {
			if (quiet && severity !== "error") return;
			const w: BodyWarning = { code, severity, message, subjects, ...(field ? { field } : {}) };
			b.warnings.push(w);
		};
		const parent = get(r.parent);
		const m = v("mass"), a = v("semiMajorAxis"), e = v("eccentricity"), rp = v("periapsis"), ra = v("apoapsis");
		const inclination = v("inclination") ?? 0;

		// Pinned values far from their models.
		for (const [key, val] of Object.entries(b.derived.values)) {
			if (!val || val.model === undefined || !(val.model > 0)) continue;
			const off = val.value / val.model - 1;
			if (Math.abs(off) > PINNED_TOLERANCE) add("pinnedFar", "hint", `${r.name}'s ${key.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)} is ${pct(Math.abs(off))} ${off > 0 ? "above" : "below"} what the model gives.`, key);
		}

		// Mole fractions.
		if ((r.class === "terrestrial" || r.class === "giant") && r.atmosphere?.gases?.length && Math.abs(b.derived.gasTotal - 1) > 0.001) {
			add("moleFractions", "error", `${r.name}'s gases add up to ${Number((b.derived.gasTotal * 100).toPrecision(6))} %, not 100 %.`, "atmosphere.gases");
		}

		if (parent && r.class !== "belt") {
			const P = parent.derived;
			const M = valueOf(P, "mass"), Rp = valueOf(P, "radius");
			if (m !== null && M !== null && m >= M) add("heavierThanParent", "error", `${r.name} is at least as heavy as ${parent.record.name}, which it orbits.`, "mass", [r.uuid, parent.record.uuid]);
			const floor = parent.record.subtype === "blackHole" ? valueOf(P, "isco") : Rp !== null ? Rp * (parent.record.class === "giant" ? 1.1 : 1) : null;
			if (rp !== null && floor !== null && rp <= floor) add("insideParent", "error", `${r.name} comes ${parent.record.subtype === "blackHole" ? "inside the innermost stable orbit of" : "inside"} ${parent.record.name}.`, "orbit.periapsis", [r.uuid, parent.record.uuid]);
			const hill = valueOf(P, "hillRadius");
			if (ra !== null && hill !== null && ra > hill) add("outsideHill", "error", `${r.name} reaches beyond ${parent.record.name}'s Hill sphere, so it would orbit ${get(parent.record.parent)?.record.name ?? "the grandparent"} instead.`, "orbit.apoapsis", [r.uuid, parent.record.uuid]);
			else if (a !== null && m !== null && M !== null && parent.record.parent !== null) {
				const pa = valueOf(P, "semiMajorAxis"), pm = M, gp = get(parent.record.parent);
				const GM = gp ? valueOf(gp.derived, "mass") : null;
				if (pa !== null && GM !== null) {
					const rH = pa * Math.cbrt(pm / (3 * GM));
					const crit = d.stableSatelliteLimit(rH, valueOf(P, "eccentricity") ?? 0, e ?? 0, inclination > 90);
					if (crit !== null && a > crit) add("unstable", "warning", `${r.name} orbits beyond the ${inclination > 90 ? "retrograde" : "prograde"} stability limit of ${parent.record.name}'s Hill sphere, so tides from ${gp!.record.name} would strip it over time.`, "orbit.semiMajorAxis", [r.uuid, parent.record.uuid]);
				}
			}
			const roche = v("rocheLimit");
			if (rp !== null && roche !== null && rp < roche) add("insideRoche", "warning", `${r.name} comes inside its Roche limit around ${parent.record.name}, where tides would tear it apart. It could become a ring.`, "orbit.periapsis", [r.uuid, parent.record.uuid]);
			const bary = v("barycenterOffset");
			if (bary !== null && Rp !== null && bary > Rp) add("binaryLike", "warning", `The barycenter of ${r.name} and ${parent.record.name} lies outside ${parent.record.name}, so they orbit each other more like a binary; the single-center model gets less accurate.`, "mass", [r.uuid, parent.record.uuid]);

			// Tidal drift of satellites of bodies that rotate.
			const sync = valueOf(P, "synchronousOrbit");
			const retro = inclination > 90;
			if (a !== null && m !== null && M !== null && Rp !== null && (retro || sync !== null)) {
				{
					const inward = retro || a < sync!;
					b.derived.decay = inward ? "inward" : "outward";
					const rate = d.tidalDrift(parentTidalResponse(parent), m, M, Rp, a, v("period"), inward);
					if (rate !== null) b.derived.values.decayRate = { value: rate, state: "derived" };
					const age = v("age");
					const t = rate !== null && roche !== null ? d.decayTime(rate, a, roche) : null;
					if (inward && t !== null && age !== null && t < age) add("decay", "warning", `${r.name} spirals inward and would reach its Roche limit within the system's age.`, "orbit.semiMajorAxis", [r.uuid, parent.record.uuid]);
				}
			}

			// Submoons.
			const gp = get(parent.record.parent);
			if (gp && !((valueOf(gp.derived, "luminosity") ?? 0) > 0) && gp.record.parent !== null && Rp !== null && Rp < 1e6) {
				add("submoon", "warning", `${r.name} orbits a moon smaller than about 1,000 km, so tides would likely remove it.`, undefined, [r.uuid, parent.record.uuid]);
			}

			// Captured-looking native moons.
			const isMoon = !((valueOf(P, "luminosity") ?? 0) > 0) && parent.record.parent !== null;
			if (isMoon && (r.origin === undefined || r.origin === "native") && (inclination > 30 || (e ?? 0) > 0.3)) {
				add("looksCaptured", "hint", `${r.name} is ${inclination > 90 ? "retrograde" : inclination > 30 ? "highly inclined" : "very eccentric"}, as captured moons are; consider a captured origin.`, "origin");
			}
		}

		// Siblings: crossing and crowded orbits, once per pair.
		const kids = b.children.map((c) => s.bodies.get(c)!).filter((c) => c.record.class !== "belt");
		for (let i = 0; i < kids.length; i++) {
			const x = kids[i]!;
			for (let j = i + 1; j < kids.length; j++) {
				const y = kids[j]!;
				const xp = valueOf(x.derived, "periapsis"), xa = valueOf(x.derived, "apoapsis"), yp = valueOf(y.derived, "periapsis"), ya = valueOf(y.derived, "apoapsis");
				if (xp === null || xa === null || yp === null || ya === null) continue;
				const [inner, outer] = (valueOf(x.derived, "semiMajorAxis") ?? 0) <= (valueOf(y.derived, "semiMajorAxis") ?? 0) ? [x, y] : [y, x];
				const ia = valueOf(inner.derived, "apoapsis")!, op = valueOf(outer.derived, "periapsis")!;
				if (ia >= op) {
					const w: BodyWarning = { code: "orbitsCross", severity: "error", message: `The orbits of ${x.record.name} and ${y.record.name} cross.`, subjects: [x.record.uuid, y.record.uuid], field: "orbit.apoapsis" };
					x.warnings.push(w);
					y.warnings.push({ ...w });
				} else if (j === i + 1) {
					const M = valueOf(b.derived, "mass"), m1 = valueOf(x.derived, "mass"), m2 = valueOf(y.derived, "mass");
					const a1 = valueOf(inner.derived, "semiMajorAxis")!, a2 = valueOf(outer.derived, "semiMajorAxis")!;
					if (M !== null && m1 !== null && m2 !== null && M > 0) {
						const rHm = Math.cbrt((m1 + m2) / (3 * M)) * ((a1 + a2) / 2);
						const delta = (a2 - a1) / rHm;
						if (delta < CROWDED_HILL) {
							const w: BodyWarning = { code: "crowded", severity: "warning", message: `${inner.record.name} and ${outer.record.name} are ${delta.toFixed(1)} mutual Hill radii apart; neighbours closer than about 10 tend to destabilize over billions of years.`, subjects: [inner.record.uuid, outer.record.uuid] };
							for (const z of [x, y]) if (!(z.record.handwave || z.record.origin === "artificial")) z.warnings.push({ ...w });
						}
					}
				}
			}
		}

		// Belts and rings.
		if (r.class === "belt" && parent) {
			const roche = v("rocheLimit"), inner = v("innerRadius"), outer = v("outerRadius");
			if (roche !== null && inner !== null && outer !== null) {
				if (r.subtype === "ring" && outer > roche) add("ringRoche", "hint", `${r.name} reaches beyond ${parent.record.name}'s Roche limit, where a ring's particles would gather into moons.`, "belt.outerRadius");
				if (r.subtype === "belt" && inner < roche) add("ringRoche", "hint", `${r.name} reaches inside ${parent.record.name}'s Roche limit, where a belt would be a ring.`, "belt.innerRadius");
			}
			// Resonance gaps from massive siblings.
			const M = valueOf(parent.derived, "mass");
			for (const c of parent.children) {
				const sib = s.bodies.get(c)!;
				const ms = valueOf(sib.derived, "mass"), as = valueOf(sib.derived, "semiMajorAxis");
				if (sib === b || ms === null || as === null || M === null || ms < 1e-6 * M) continue;
				for (const [p, q] of RESONANCES) {
					const dist = as * (q / p) ** (2 / 3);
					if (inner !== null && outer !== null && dist >= inner && dist <= outer) b.derived.resonances.push({ sibling: c, p, q, distance: dist });
				}
			}
		}

		// Class checks.
		switch (r.class) {
			case "star": {
				const Ms = m === null ? null : m / SOLAR_MASS;
				if (Ms !== null && (Ms < STAR_MASS_RANGE[0] || Ms > STAR_MASS_RANGE[1])) add("outOfRange", "warning", `${r.name}'s mass is outside 0.08 to 150 solar masses, where stars exist.`, "bulk.mass");
				const inputs = ["luminosity", "radius", "temperature"].filter((f) => r.bulk?.[f as "radius"] !== undefined).length;
				if (b.derived.lifeStage === "giantBranch" && inputs < 2) add("giantBranch", "warning", `${r.name} has left the main sequence, so its fitted radius and luminosity no longer apply: pin two of its luminosity, radius and temperature.`, "bulk");
				if (b.derived.lifeStage === "ended") add("starEnded", "hint", `${r.name} is older than its lifetime; it would now be a ${{ whiteDwarf: "white dwarf", neutronStar: "neutron star", blackHole: "black hole" }[b.derived.remnantFate ?? "whiteDwarf"]}.`, "age");
				break;
			}
			case "remnant": {
				const range = REMNANT_MASS_RANGE[(r.subtype ?? "whiteDwarf") as RemnantType];
				const Ms = m === null ? null : m / SOLAR_MASS;
				if (Ms !== null && (Ms < range[0] || Ms > range[1])) add("outOfRange", "warning", `${r.name}'s mass is outside the ${range[0]} to ${range[1] === Infinity ? "∞" : range[1]} solar masses ${r.subtype === "blackHole" ? "of stellar black holes" : r.subtype === "neutronStar" ? "neutron stars have" : "white dwarfs have"}.`, "bulk.mass");
				break;
			}
			case "giant": {
				const rho = v("density");
				if (r.subtype === "gasGiant" && rho !== null && rho > 3500) add("outOfRange", "warning", `${r.name} is denser than rock for a gas giant.`, "bulk.radius");
				const range = GIANT_MASS_RANGE[(r.subtype ?? "gasGiant") as GiantType];
				if (m !== null && (m < range[0] * 0.5 || m > range[1] * 2)) add("outOfRange", "hint", `${r.name}'s mass is far from the usual range of its subtype.`, "bulk.mass");
				const Teq = v("equilibriumTemperature");
				if (Teq !== null && Teq > 1000) add("hotGiant", "hint", `${r.name} is a hot giant (${Math.round(Teq)} K): it may be inflated up to 2 Jupiter radii; pin its radius.`, "bulk.radius");
				const native = b.children.map((c) => s.bodies.get(c)!).filter((c) => c.record.class !== "belt" && (c.record.origin === undefined || c.record.origin === "native"));
				const moonMass = native.reduce((sum, c) => sum + (valueOf(c.derived, "mass") ?? 0), 0);
				if (m !== null && moonMass > 1e-4 * m) add("moonSystemHeavy", "hint", `${r.name}'s native moons weigh ${(moonMass / m).toExponential(1)} of it, above the 10⁻⁴ giants usually form; consider an impact or capture origin.`);
				break;
			}
			case "terrestrial": {
				if (m !== null && m > 10 * EARTH_MASS) {
					add("outOfRange", "warning", `${r.name} is above about 10 Earth masses, where rocky planets are rare.`, "bulk.mass");
					const light = get(b.derived.light), link = get(b.link);
					const frost = light ? valueOf(light.derived, "frostLine") : null;
					const la = link ? valueOf(link.derived, "semiMajorAxis") : null;
					if (frost !== null && la !== null && la >= 0.8 * frost) add("wouldBeGiant", "hint", `${r.name} formed near or beyond the frost line at this mass, so it would likely have become a giant.`, "bulk.mass");
				}
				for (const g of b.derived.gases) if (g.retained === false) add("atmosphereEscapes", "warning", `${r.name} can't hold its ${g.label.toLowerCase()} for long: it is too warm or too light.`, "atmosphere.gases");
				const W = v("waterFraction") ?? 0, Ts = v("surfaceTemperature"), P = v("pressure") ?? 0;
				if (W > 0.1 && Ts !== null && Ts > 273 && !(P > 0)) add("icyTooHot", "hint", `${r.name} is icy but too warm for surface ice without an atmosphere.`, "climate");
				if (r.traits?.habitable && b.derived.liquidWater === false) add("habitableNoWater", "hint", `${r.name} is marked habitable, but liquid water isn't possible on its surface.`, "traits.habitable");
				break;
			}
			case "minor": {
				const R = v("radius"), P = v("rotationPeriod"), limit = v("spinLimit");
				if (R !== null && R > RUBBLE_PILE_RADIUS && P !== null && limit !== null && P < limit) add("spinLimit", "warning", `${r.name} spins faster than a rubble pile of its density survives.`, "spin.period");
				if (R !== null && R > roundingRadius(v("density"))) add("shouldBeRound", "hint", `${r.name} is large enough to pull itself round: consider making it terrestrial.`, "class");
				break;
			}
		}
	}
	// The solver's own warnings and hints too.
	for (const b of s.bodies.values()) {
		if (b.record.handwave === true || b.record.origin === "artificial") b.warnings = b.warnings.filter((w) => w.severity === "error");
	}
}
