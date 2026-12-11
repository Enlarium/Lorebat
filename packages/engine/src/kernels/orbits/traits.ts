// Traits: docs/astronomy/physics/traits.md.
//
// Tags on a body's card. Most are derived so they stay consistent with the numbers; habitable,
// volcanic and pulsar are the user's, and flare star and differentiated can be overridden.
import { TIDALLY_HEATED_FLUX } from "./terrestrial.js";
import { valueOf, type Solution, type SolvedBody } from "./system.js";
import type { Trait } from "./types.js";

/** A round body's radius above which it is differentiated by default, m. */
export const DIFFERENTIATED_RADIUS = 200_000;
/** A pinned giant radius this far above the fit is inflated. */
export const INFLATED = 0.2;

export function deriveTraits(s: Solution, b: SolvedBody): void {
	const r = b.record;
	const dv = b.derived;
	const v = (id: Parameters<typeof valueOf>[1]) => valueOf(dv, id);
	const out: Trait[] = [];
	const parent = r.parent === null ? undefined : s.bodies.get(r.parent);
	if (r.spin?.mode === "locked") out.push("tidallyLocked");
	if (r.spin?.mode === "resonant") out.push("resonance");
	if ((r.class === "terrestrial" || r.class === "minor") && (v("tidalFlux") ?? 0) > TIDALLY_HEATED_FLUX) out.push("tidallyHeated");
	if (r.class === "terrestrial" || r.class === "minor") {
		const R = v("radius");
		if (r.traits?.differentiated ?? (R !== null && R > DIFFERENTIATED_RADIUS)) out.push("differentiated");
	}
	if (b.children.some((c) => s.bodies.get(c)!.record.subtype === "ring")) out.push("ringed");
	if (r.class === "terrestrial" && dv.liquidWater) out.push("liquidWater");
	if (parent && dv.light !== null && b.link !== null) {
		const light = s.bodies.get(dv.light)!, link = s.bodies.get(b.link)!;
		const a = valueOf(link.derived, "semiMajorAxis"), inner = valueOf(light.derived, "habitableZoneInner"), outer = valueOf(light.derived, "habitableZoneOuter");
		if (a !== null && inner !== null && outer !== null && a >= inner && a <= outer) out.push("inHabitableZone");
	}
	if (r.class === "terrestrial" && r.traits?.habitable) out.push("habitable");
	if (r.class === "terrestrial" && r.traits?.volcanic) out.push("volcanic");
	if (r.origin === "captured") out.push("captured");
	if (r.subtype === "neutronStar" && r.traits?.pulsar) out.push("pulsar");
	if (r.class === "star" && (r.traits?.flareStar ?? dv.spectralType?.startsWith("M") ?? false)) out.push("flareStar");
	const Rm = dv.values.radius?.model;
	if (r.class === "giant" && Rm !== undefined && v("radius")! > Rm * (1 + INFLATED)) out.push("inflated");
	const bary = v("barycenterOffset"), Rp = parent ? valueOf(parent.derived, "radius") : null;
	if (bary !== null && Rp !== null && bary > Rp) out.push("binaryLike");
	dv.traits = out;
}
