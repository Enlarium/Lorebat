// Solving groups: docs/astronomy/solving.md.
//
// A group is a set of fields related by equations; a fixed number of them, the inputs, fix the
// rest. Each input is pinned by the user or a stored default. This module says which input sets
// are valid and how pinning and releasing change them. Pure, shared by the solver and the editor.
import type { BodyClass, BodySubtype, BulkField, ClimateField, OrbitField, RotationMode, SpinField } from "./types.js";

export interface GroupSpec<F extends string> {
	/** Every field of the group, in display order. */
	readonly fields: readonly F[];
	/** Whether a set of inputs fixes the group. */
	valid(inputs: ReadonlySet<F>): boolean;
}

/** Every valid input set of a group, worked out ahead of time so the editor knows what to offer. */
export function validSets<F extends string>(spec: GroupSpec<F>): F[][] {
	const hit = VALID_SETS.get(spec);
	if (hit) return hit as F[][];
	const out: F[][] = [];
	const n = spec.fields.length;
	for (let mask = 0; mask < 1 << n; mask++) {
		const set = spec.fields.filter((_, i) => mask & (1 << i));
		if (spec.valid(new Set(set))) out.push(set);
	}
	VALID_SETS.set(spec, out);
	return out;
}
const VALID_SETS = new WeakMap<GroupSpec<string>, string[][]>();

/** Whether some valid set holds every input of `inputs`: an incomplete group that more pins can finish. */
export function partial<F extends string>(spec: GroupSpec<F>, inputs: ReadonlySet<F>): boolean {
	return validSets(spec).some((s) => [...inputs].every((f) => s.includes(f)));
}

export interface GroupState<F extends string> {
	/** The stored inputs, pinned or default. */
	inputs: F[];
	/** The pinned inputs, least recently edited first. */
	pinned: F[];
}

/**
 * Pins `field`, typed into or clicked: it becomes the newest pin. When the group then has more
 * inputs than it takes, defaults are released until it fits; pins never are. A field that fits no
 * valid set beside the pins is blocked: nothing changes, and `blockedBy` names the pins in the way.
 */
export function pin<F extends string>(spec: GroupSpec<F>, state: GroupState<F>, field: F): GroupState<F> & { released: F[]; blockedBy: F[] } {
	const blockedBy = blockers(spec, state.pinned, field);
	if (blockedBy.length > 0) return { inputs: [...state.inputs], pinned: [...state.pinned], released: [], blockedBy };
	const pinned = [...state.pinned.filter((f) => f !== field), field];
	const inputs = state.inputs.includes(field) ? [...state.inputs] : [...state.inputs, field];
	const set = new Set(inputs);
	if (spec.valid(set) || partial(spec, set)) return { inputs, pinned, released: [], blockedBy };
	const defaults = inputs.filter((f) => !pinned.includes(f));
	// One default is usually enough, and leaves the group fully given.
	for (const f of defaults) {
		const without = inputs.filter((x) => x !== f);
		if (spec.valid(new Set(without))) return { inputs: without, pinned, released: [f], blockedBy };
	}
	// Else drop defaults until what is left is part of some valid set; the pins alone are.
	const kept = [...inputs];
	const released: F[] = [];
	for (const f of defaults) {
		if (partial(spec, new Set(kept))) break;
		kept.splice(kept.indexOf(f), 1);
		released.push(f);
	}
	return { inputs: kept, pinned, released, blockedBy };
}

/** The pins that keep `field` from being set: none when some valid set holds them all and it. */
function blockers<F extends string>(spec: GroupSpec<F>, pinned: readonly F[], field: F): F[] {
	if (pinned.includes(field) || partial(spec, new Set([...pinned, field]))) return [];
	// Those whose unpinning alone would free it, else every pin.
	const freeing = pinned.filter((p) => partial(spec, new Set([...pinned.filter((x) => x !== p), field])));
	return freeing.length > 0 ? freeing : [...pinned];
}

/** What pinning `field` would release, for naming it before the user commits. */
export function wouldRelease<F extends string>(spec: GroupSpec<F>, state: GroupState<F>, field: F): F[] {
	return pin(spec, state, field).released;
}

/**
 * Releases a pinned input whose value was deleted. In a group that still holds with it gone it
 * becomes derived; otherwise it stays as a default, keeping its value so nothing jumps.
 */
export function release<F extends string>(spec: GroupSpec<F>, state: GroupState<F>, field: F): GroupState<F> & { kept: boolean } {
	const pinned = state.pinned.filter((f) => f !== field);
	const without = state.inputs.filter((f) => f !== field);
	if (spec.valid(new Set(without))) return { inputs: without, pinned, kept: false };
	return { inputs: [...state.inputs], pinned, kept: state.inputs.includes(field) };
}

const ofSize = <F extends string>(fields: readonly F[], ...sizes: number[]): GroupSpec<F> => ({ fields, valid: (s) => sizes.includes(s.size) });

/** The orbit shape: any two of a, T, e, r_peri and r_apo, except a with T. */
export const ORBIT_GROUP: GroupSpec<OrbitField> = {
	fields: ["semiMajorAxis", "period", "eccentricity", "periapsis", "apoapsis"],
	valid: (s) => s.size === 2 && !(s.has("semiMajorAxis") && s.has("period")),
};

/** Free rotation takes one of the sidereal period and the solar day; locked and resonant rotation take none. */
const SPIN_FIXED: GroupSpec<SpinField> = { fields: ["period", "solarDay"], valid: (s) => s.size === 0 };
const SPIN_FREE: GroupSpec<SpinField> = ofSize(["period", "solarDay"], 1);
export function spinGroup(mode: RotationMode | undefined): GroupSpec<SpinField> {
	return mode === "locked" || mode === "resonant" ? SPIN_FIXED : SPIN_FREE;
}

/** The greenhouse: one of τ, T_s, ΔT and T_s / T_eq. */
export const CLIMATE_GROUP: GroupSpec<ClimateField> = ofSize(["opticalDepth", "surfaceTemperature", "warming", "greenhouseFactor"], 1);

const SIZE_KEYS = ["mass", "radius", "density", "gravity", "escapeVelocity"] as const satisfies readonly BulkField[];

/**
 * The class's physical group:
 * - a star: any one of M, L, R, T_eff and spectral type on the main sequence, or M with one or
 *   two of L, R and T_eff (the giant branch, or values pinned over the fits);
 * - a white dwarf or neutron star: M, with R and L pinned over their models if wanted; a black
 *   hole: M;
 * - a giant: any one of M, R, ρ, g and v_esc (the radius from the fit), or any two;
 * - a terrestrial body: any two of M, R, ρ, g, v_esc and CMF (dry), or of M, R, ρ, g, v_esc and
 *   W, adding CMF as a third;
 * - a minor body: any one of M, ρ, g and v_esc (the radius comes from its semi-axes).
 */
export function bulkGroup(cls: BodyClass, subtype?: BodySubtype): GroupSpec<BulkField> {
	const key = `${cls}/${subtype ?? ""}`;
	let spec = BULK_GROUPS.get(key);
	if (!spec) BULK_GROUPS.set(key, (spec = makeBulkGroup(cls, subtype)));
	return spec;
}
const BULK_GROUPS = new Map<string, GroupSpec<BulkField>>();

function makeBulkGroup(cls: BodyClass, subtype?: BodySubtype): GroupSpec<BulkField> {
	switch (cls) {
		case "star":
			return {
				fields: ["mass", "luminosity", "radius", "temperature", "spectralType"],
				valid: (s) => {
					if (s.size === 1) return true;
					if (!s.has("mass") || s.has("spectralType")) return false;
					return s.size === 2 || s.size === 3;
				},
			};
		case "remnant": {
			if (subtype === "blackHole") return { fields: ["mass"], valid: (s) => s.size === 1 && s.has("mass") };
			return { fields: ["mass", "radius", "luminosity"], valid: (s) => s.has("mass") };
		}
		case "giant":
			return ofSize(SIZE_KEYS, 1, 2);
		case "terrestrial":
			return {
				fields: [...SIZE_KEYS, "coreMassFraction", "waterFraction"],
				valid: (s) => {
					const sizes = SIZE_KEYS.filter((k) => s.has(k)).length;
					const cmf = s.has("coreMassFraction"), w = s.has("waterFraction");
					if (!w) return s.size === 2 && sizes + (cmf ? 1 : 0) === 2;
					// Water-rich: W with one size, and CMF optionally as a third.
					return sizes === 1 && s.size === (cmf ? 3 : 2);
				},
			};
		case "minor":
			return ofSize(["mass", "density", "gravity", "escapeVelocity"], 1);
		case "belt":
			return { fields: [], valid: (s) => s.size === 0 };
	}
}
