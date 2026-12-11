// Minor bodies and belts: docs/astronomy/physics/minor-bodies.md and docs/astronomy/physics/belts-and-rings.md.
//
// SI in and out; null when an input is missing or out of range.
import type { BeltComposition, MinorMaterial } from "./types.js";
import { AU, G, SOLAR_LUMINOSITY } from "./units.js";

const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);

/** Default density of a minor body by material, kg/m³. */
export const MINOR_DENSITY: Readonly<Record<MinorMaterial, number>> = { comet: 500, carbonaceous: 1200, stony: 2700, metallic: 4000 };

/** Particle density of a belt or ring by composition, kg/m³. */
export const BELT_DENSITY: Readonly<Record<BeltComposition, number>> = { ice: 920, carbonaceous: 1200, rock: 2700, metal: 4000, mixed: 2000 };

/** Volume and mean radius of a triaxial body with semi-axes a, b, c. */
export function triaxial(a: number, b: number, c: number): { volume: number; meanRadius: number } {
	return { volume: (4 / 3) * Math.PI * a * b * c, meanRadius: Math.cbrt(a * b * c) };
}

/** The fastest rotation a rubble pile of density ρ survives: P_min = √(3π / Gρ), s. */
export function spinLimit(rho: number | null): number | null {
	return ok(rho) && rho > 0 ? Math.sqrt((3 * Math.PI) / (G * rho)) : null;
}

/** Rubble piles smaller than this, m, are held by cohesion and may spin faster than the limit. */
export const RUBBLE_PILE_RADIUS = 150;

/** Within this distance of its star, m, a comet's ice sublimates: 3 au × √L. */
export function cometActivityDistance(L: number | null): number | null {
	return ok(L) && L > 0 ? 3 * AU * Math.sqrt(L / SOLAR_LUMINOSITY) : null;
}

/** Mean radius above which a body pulls itself round, m: 200 km for icy bodies, 300 km for rocky ones. */
export function roundingRadius(density: number | null): number {
	return ok(density) && density < 2000 ? 200_000 : 300_000;
}

/** A belt's surface density Σ = M / π (r_out² − r_in²), kg/m². */
export function surfaceDensity(m: number, inner: number, outer: number): number | null {
	return outer > inner && m > 0 ? m / (Math.PI * (outer * outer - inner * inner)) : null;
}

/** Mean-motion resonances checked inside a sibling's orbit (p > q) and outside it (p < q). */
export const RESONANCES: readonly [number, number][] = [
	[2, 1],
	[3, 1],
	[5, 2],
	[7, 3],
	[2, 3],
	[1, 2],
];

/** The distance of a p:q resonance with a sibling at `a`: a (q / p)^⅔. */
export function resonanceDistance(a: number, p: number, q: number): number {
	return a * (q / p) ** (2 / 3);
}
