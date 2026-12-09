// The shapes the orbits kernel reads and gives. Kernels import nothing from @lorebat, so these
// mirror @lorebat/protocol's astronomy types, which are structurally the same; keep them in step.
type Uuid = string;

export type BodyKind = "system" | "star" | "planet" | "moon" | "minor";
export type MassUnit = "kg" | "earthMass" | "jupiterMass" | "solarMass";
export type LengthUnit = "m" | "km" | "earthRadius" | "jupiterRadius" | "solarRadius" | "au";
export type TimeUnit = "s" | "h" | "earthDay" | "localDay" | "julianYear" | "megayear" | "gigayear";
export type AngularMomentumUnit = "kgm2s";
export type LuminosityUnit = "W" | "solarLuminosity";
export type TemperatureUnit = "K" | "celsius";
export type PressureUnit = "Pa" | "kPa" | "bar" | "atm";
export type MagneticFieldUnit = "gauss" | "tesla";
export type MassRateUnit = "kgPerS" | "solarMassPerYear";
export type QuantityUnit = MassUnit | LengthUnit | TimeUnit | AngularMomentumUnit | LuminosityUnit | TemperatureUnit | PressureUnit | MagneticFieldUnit | MassRateUnit;

/** An exact decimal m × 10^e. */
export interface Decimal {
	m: number;
	e: number;
}

/** An exact decimal in a unit (docs/format/specification.md#quantities). */
export interface Quantity<U extends QuantityUnit = QuantityUnit> extends Decimal {
	unit: U;
}

/** An orbit as given: one of semiMajorAxis and period, at most one of eccentricity and angularMomentum. */
export interface OrbitDraft {
	semiMajorAxis?: Quantity<LengthUnit>;
	period?: Quantity<TimeUnit>;
	eccentricity?: Decimal;
	angularMomentum?: Quantity<AngularMomentumUnit>;
	inclination?: Decimal;
	ascendingNode?: Decimal;
	periapsisArgument?: Decimal;
	meanAnomaly?: Decimal;
	epochDay?: number;
}

/** Rotation as given: one of period, solarDay and angularMomentum. */
export interface SpinDraft {
	period?: Quantity<TimeUnit>;
	/** Mean solar day; the sidereal period follows from it and the orbital period. */
	solarDay?: Quantity<TimeUnit>;
	angularMomentum?: Quantity<AngularMomentumUnit>;
	retrograde?: boolean;
	axialTilt?: Decimal;
	/** Degrees: the true anomaly at the northern summer solstice, where the north pole leans most toward what the body orbits. */
	tiltDirection?: Decimal;
	/** Degrees: the prime meridian's angle east of the equinox at the spin epoch (the orbit's epoch day, else day 0). */
	primeMeridian?: Decimal;
	inertiaFactor?: Decimal;
}

/** A star's bulk composition: at most two of these; the rest follow (docs/design/astronomy.md#stars). */
export interface CompositionDraft {
	/** [Fe/H], dex. */
	metallicity?: Decimal;
	/** Mass fractions X, Y and Z, 0 to 1. */
	hydrogen?: Decimal;
	helium?: Decimal;
	metals?: Decimal;
}

/** One gas of an atmosphere: a known id (GASES) or any name with its molar mass, g/mol. */
export interface GasShare {
	gas: string;
	/** Share of the atmosphere by volume, 0 to 1. */
	fraction: Decimal;
	molarMass?: Decimal;
}

export interface AtmosphereDraft {
	/** Surface pressure. */
	pressure: Quantity<PressureUnit>;
	gases?: GasShare[];
}

/** A body's stored fields, without its header or article. */
export interface BodyDraft {
	name: string;
	aliases?: string[];
	kind: BodyKind;
	parent: Uuid | null;
	mass?: Quantity<MassUnit>;
	radius?: Quantity<LengthUnit>;
	luminosity?: Quantity<LuminosityUnit>;
	temperature?: Quantity<TemperatureUnit>;
	albedo?: Decimal;
	orbit?: OrbitDraft;
	spin?: SpinDraft;
	// Stars.
	composition?: CompositionDraft;
	age?: Quantity<TimeUnit>;
	/** Peak-to-peak half amplitude of the luminosity over the activity cycle, as a fraction (±). */
	luminosityVariance?: Decimal;
	activityCycle?: Quantity<TimeUnit>;
	magneticField?: Quantity<MagneticFieldUnit>;
	uvLuminosity?: Quantity<LuminosityUnit>;
	xrayLuminosity?: Quantity<LuminosityUnit>;
	massLossRate?: Quantity<MassRateUnit>;
	// Planets, moons and minor bodies.
	/** Mass fraction of the iron core, 0 to 1; with mass, it gives the radius of a rocky body. */
	coreMassFraction?: Decimal;
	/** Mean surface temperature, or the greenhouse factor T_surface / T_eq: at most one. */
	surfaceTemperature?: Quantity<TemperatureUnit>;
	greenhouse?: Decimal;
	atmosphere?: AtmosphereDraft;
	/** What the body looks like, in words. */
	appearance?: string;
}

/** Where a derived value comes from: typed by the user, following from other given values, or a model's estimate. */
export type ValueSource = "given" | "derived" | "model";

export interface Sourced {
	value: number;
	source: ValueSource;
}

export interface StarDerived {
	/** Radius, m; luminosity, W; effective temperature, K. */
	radius: Sourced | null;
	luminosity: Sourced | null;
	temperature: Sourced | null;
	/** Such as "F9.2 V"; the class letter alone, and the luminosity class (V, IV, III, II, I or D). */
	spectralType: string | null;
	spectralClass: string | null;
	luminosityClass: string | null;
	/** A name for the star's colour, and its blackbody colour as #rrggbb. */
	colorName: string | null;
	color: string | null;
	bolometricMagnitude: number | null;
	/** s. */
	mainSequenceLifetime: number | null;
	age: number | null;
	remainingLifetime: number | null;
	/** m. */
	frostLine: number | null;
	composition: { metallicity: Sourced; hydrogen: Sourced; helium: Sourced; metals: Sourced } | null;
	/** Convective turnover time, s, and Rossby number P_rot / τ. */
	convectiveTurnover: number | null;
	rossby: number | null;
	/** W. */
	xrayLuminosity: Sourced | null;
	uvLuminosity: Sourced | null;
	/** Mean surface field, T. */
	magneticField: Sourced | null;
	/** kg/s. */
	massLossRate: Sourced | null;
	luminosityVariance: number | null;
	/** s. */
	activityCycle: number | null;
}

export type PlanetClass = "dwarf" | "terrestrial" | "superEarth" | "megaEarth" | "iceWorld" | "miniNeptune" | "iceGiant" | "gasGiant" | "brownDwarf";

export interface PlanetDerived {
	/** m. */
	radius: Sourced | null;
	coreMassFraction: Sourced | null;
	planetClass: PlanetClass | null;
	/** Latitudes, degrees. */
	tropics: number | null;
	polarCircles: number | null;
	/** K. */
	surfaceTemperature: Sourced | null;
	greenhouse: Sourced | null;
	atmosphere: {
		/** Pa. */
		pressure: number;
		/** kg/mol, kg/m³, m; null when a gas's molar mass isn't known or no temperature is. */
		meanMolarMass: number | null;
		density: number | null;
		scaleHeight: number | null;
		/** The shares as given, with their partial pressures, Pa. */
		gases: { gas: string; label: string; fraction: number; partialPressure: number }[];
		/** Sum of the shares. */
		total: number;
	} | null;
	/** Bodies of kind moon orbiting it, nearest first; major ones are massive enough to be round. */
	moons: { uuid: Uuid; name: string; major: boolean }[];
}

/** What follows from a body's given values, in SI units; null where it can't be computed. */
export interface BodyDerived {
	/** Own mass, kg (0 when not given). */
	mass: number;
	/** Own mass plus everything orbiting it, kg. A system's mass. */
	totalMass: number;
	/** The mass this body orbits, kg, and μ = G(M + m). */
	centralMass: number | null;
	mu: number | null;
	semiMajorAxis: number | null;
	/** Sidereal orbital period, s. */
	period: number | null;
	eccentricity: number | null;
	/** Orbital angular momentum, kg·m²/s. */
	orbitalMomentum: number | null;
	periapsis: number | null;
	apoapsis: number | null;
	/** Sidereal rotation period, s, and spin angular momentum. */
	rotationPeriod: number | null;
	spinMomentum: number | null;
	/** Mean solar day, s. */
	solarDay: number | null;
	/** Synodic period seen from the parent, as the parent orbits its own parent, s (a moon's month). */
	synodicPeriod: number | null;
	/** Radius, m, given or modelled. */
	radius: number | null;
	/** Luminosity, W, given or modelled. */
	luminosity: number | null;
	surfaceGravity: number | null;
	escapeVelocity: number | null;
	density: number | null;
	/** Flux from the system's light, W/m², and relative to Earth's. */
	insolation: number | null;
	insolationEarth: number | null;
	equilibriumTemperature: number | null;
	/** Of a luminous body, m. */
	habitableZone: { inner: number; outer: number } | null;
	hillRadius: number | null;
	/** Rigid-body Roche limit of this body around its parent, m. */
	rocheLimit: number | null;
	/** Of a star. */
	star: StarDerived | null;
	/** Of a planet, moon or minor body. */
	planet: PlanetDerived | null;
}

export type BodyWarningCode = "parentMissing" | "loop" | "orbitInvalid" | "momentumTooLarge" | "mutualOrbit" | "unstable" | "insideRoche" | "orbitsCross" | "homeDay" | "overdetermined" | "compositionInvalid" | "atmosphereSum" | "belowAbsoluteZero" | "pastMainSequence";

/** Shown, never stored (docs/design/astronomy.md#derived-values). */
export interface BodyWarning {
	code: BodyWarningCode;
	message: string;
	subjects: Uuid[];
}

