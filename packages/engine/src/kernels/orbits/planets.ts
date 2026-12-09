// Planets, moons and minor bodies: docs/design/astronomy.md#planets.
//
// SI in, SI out; null when an input is missing or out of range.
import type { AtmosphereDraft, PlanetClass, PlanetDerived } from "./types.js";
import { decimalValue, EARTH_MASS, GAS_CONSTANT } from "./units.js";

/** Earth's mean radius, m: Zeng's fit is in units of it (the R⊕ unit is the equatorial radius). */
const EARTH_MEAN_RADIUS = 6.371e6;

const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);

/** Radius, m, of a rocky body of mass `m` kg and core mass fraction `cmf` (Zeng et al. 2016). */
export function rockyRadius(m: number | null, cmf: number | null): number | null {
	if (!ok(m) || !ok(cmf) || !(m > 0) || cmf < 0 || cmf > 1) return null;
	return (1.07 - 0.21 * cmf) * (m / EARTH_MASS) ** (1 / 3.7) * EARTH_MEAN_RADIUS;
}

/** The core mass fraction a rocky body of mass `m` and radius `r` needs, or null when none from 0 to 1 fits. */
export function coreMassFraction(m: number | null, r: number | null): number | null {
	if (!ok(m) || !ok(r) || !(m > 0) || !(r > 0)) return null;
	const cmf = (1.07 - r / EARTH_MEAN_RADIUS / (m / EARTH_MASS) ** (1 / 3.7)) / 0.21;
	return cmf >= -1e-9 && cmf <= 1 + 1e-9 ? Math.max(0, Math.min(1, cmf)) : null;
}

export const PLANET_CLASS_LABELS: Readonly<Record<PlanetClass, string>> = {
	dwarf: "Dwarf",
	terrestrial: "Terrestrial",
	superEarth: "Super-Earth",
	megaEarth: "Mega-Earth",
	iceWorld: "Icy",
	miniNeptune: "Mini-Neptune",
	iceGiant: "Ice giant",
	gasGiant: "Gas giant",
	brownDwarf: "Brown dwarf",
};

/** A rough class from mass and, when known, density (kg/m³). */
export function planetClass(m: number | null, density: number | null): PlanetClass | null {
	if (!ok(m) || !(m > 0)) return null;
	const M = m / EARTH_MASS;
	if (M >= 4130) return "brownDwarf"; // 13 Jupiter masses
	if (M >= 50) return "gasGiant";
	if (M >= 10 && (density === null || density < 3000)) return "iceGiant";
	if (M < 0.03) return "dwarf";
	const rocky = density === null || density >= 3000;
	if (rocky) return M < 2 ? "terrestrial" : M < 10 ? "superEarth" : "megaEarth";
	return M < 1 ? "iceWorld" : "miniNeptune";
}

/** Tropics and polar circles, degrees of latitude, from the axial tilt in degrees. */
export function climateZones(tilt: number | null): { tropics: number; polarCircles: number } | null {
	if (!ok(tilt) || tilt < 0 || tilt > 180) return null;
	const obliquity = tilt > 90 ? 180 - tilt : tilt;
	return { tropics: obliquity, polarCircles: 90 - obliquity };
}

/** Sidereal rotation, s, from a solar day and an orbital period: 1 / T_sid = 1 / T_sol ± 1 / P. */
export function siderealFromSolar(solar: number | null, period: number | null, retrograde = false): number | null {
	if (!ok(solar) || !(solar > 0)) return null;
	if (!ok(period) || !(period > 0)) return null;
	const inv = retrograde ? 1 / solar - 1 / period : 1 / solar + 1 / period;
	return inv > 0 ? 1 / inv : null;
}

/** Molar masses, kg/mol, of the gases an atmosphere can name by id. */
export const GASES: Readonly<Record<string, { label: string; molarMass: number }>> = {
	N2: { label: "Nitrogen", molarMass: 0.028014 },
	O2: { label: "Oxygen", molarMass: 0.031998 },
	Ar: { label: "Argon", molarMass: 0.039948 },
	CO2: { label: "Carbon dioxide", molarMass: 0.044009 },
	H2O: { label: "Water vapour", molarMass: 0.018015 },
	CH4: { label: "Methane", molarMass: 0.016043 },
	H2: { label: "Hydrogen", molarMass: 0.002016 },
	He: { label: "Helium", molarMass: 0.0040026 },
	Ne: { label: "Neon", molarMass: 0.02018 },
	Kr: { label: "Krypton", molarMass: 0.083798 },
	Xe: { label: "Xenon", molarMass: 0.131293 },
	CO: { label: "Carbon monoxide", molarMass: 0.02801 },
	SO2: { label: "Sulfur dioxide", molarMass: 0.064066 },
	NH3: { label: "Ammonia", molarMass: 0.017031 },
	O3: { label: "Ozone", molarMass: 0.047997 },
	N2O: { label: "Nitrous oxide", molarMass: 0.044013 },
	H2S: { label: "Hydrogen sulfide", molarMass: 0.03408 },
	NO2: { label: "Nitrogen dioxide", molarMass: 0.046006 },
};

/**
 * An atmosphere's mean molar mass, partial pressures, surface density ρ = P M̄ / R T and scale
 * height H = R T / M̄ g, at surface temperature `T` K and gravity `g`.
 */
export function atmosphere(a: AtmosphereDraft, pressure: number, T: number | null, g: number | null): NonNullable<PlanetDerived["atmosphere"]> {
	let total = 0;
	let molar = 0;
	let known = true;
	const gases = (a.gases ?? []).map((s) => {
		const fraction = decimalValue(s.fraction);
		const table = GASES[s.gas];
		const mm = s.molarMass ? decimalValue(s.molarMass) / 1000 : table?.molarMass;
		total += fraction;
		if (mm === undefined || !(mm > 0)) known = false;
		else molar += fraction * mm;
		return { gas: s.gas, label: table?.label ?? s.gas, fraction, partialPressure: fraction * pressure };
	});
	const meanMolarMass = known && total > 0 ? molar / total : null;
	const density = meanMolarMass !== null && ok(T) && T > 0 ? (pressure * meanMolarMass) / (GAS_CONSTANT * T) : null;
	const scaleHeight = meanMolarMass !== null && ok(T) && T > 0 && ok(g) && g > 0 ? (GAS_CONSTANT * T) / (meanMolarMass * g) : null;
	return { pressure, meanMolarMass, density, scaleHeight, gases, total };
}

/** Whether a moon is massive or large enough to have pulled itself round. */
export function isMajorMoon(m: number | null, r: number | null): boolean {
	return (ok(m) && m >= 1e20) || (ok(r) && r >= 200_000);
}
