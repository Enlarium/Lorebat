// The shapes the orbits kernel reads and gives. Kernels import nothing from @lorebat, so these
// mirror @lorebat/protocol's astronomy types, which are structurally the same; keep them in step.
type Uuid = string;

export type BodyClass = "star" | "remnant" | "giant" | "terrestrial" | "minor" | "belt";
export type RemnantType = "whiteDwarf" | "neutronStar" | "blackHole";
export type GiantType = "gasGiant" | "iceGiant" | "brownDwarf";
export type MinorType = "asteroid" | "comet" | "smallMoon";
export type BeltType = "belt" | "ring";
export type BodySubtype = RemnantType | GiantType | MinorType | BeltType;
export type FormationOrigin = "native" | "captured" | "impact" | "accreted" | "artificial";
export type MinorMaterial = "comet" | "carbonaceous" | "stony" | "metallic";
export type BeltComposition = "ice" | "rock" | "carbonaceous" | "metal" | "mixed";
export type RotationMode = "free" | "locked" | "resonant";

export type MassUnit = "kg" | "earthMass" | "jupiterMass" | "solarMass";
export type LengthUnit = "m" | "km" | "earthRadius" | "jupiterRadius" | "solarRadius" | "au";
export type TimeUnit = "ms" | "s" | "h" | "earthDay" | "julianYear" | "megayear" | "gigayear";
export type LuminosityUnit = "W" | "solarLuminosity" | "bolometricMagnitude";
export type TemperatureUnit = "K" | "celsius";
export type PressureUnit = "Pa" | "kPa" | "bar" | "atm";
export type MagneticFieldUnit = "gauss" | "tesla";
export type MassRateUnit = "kgPerS" | "solarMassPerYear";
export type DensityUnit = "kgPerM3" | "gPerCm3";
export type AccelerationUnit = "mPerS2" | "standardGravity";
export type SpeedUnit = "mPerS" | "kmPerS";
export type QuantityUnit = MassUnit | LengthUnit | TimeUnit | LuminosityUnit | TemperatureUnit | PressureUnit | MagneticFieldUnit | MassRateUnit | DensityUnit | AccelerationUnit | SpeedUnit;

/** An exact decimal m × 10^e. */
export interface Decimal {
	m: number;
	e: number;
}

/** An exact decimal in a unit (docs/format/quantities.md). */
export interface Quantity<U extends QuantityUnit = QuantityUnit> extends Decimal {
	unit: U;
}

/**
 * A solving group's stored inputs: each is pinned (listed in `pinned`, least recently edited
 * first) or a default (stored but not listed). Values not stored are derived.
 */
export interface Pins<F extends string> {
	pinned?: F[];
}

/** The class's physical solving group (docs/astronomy/solving.md). */
export interface BulkDraft extends Pins<BulkField> {
	mass?: Quantity<MassUnit>;
	/** Mean radius. */
	radius?: Quantity<LengthUnit>;
	luminosity?: Quantity<LuminosityUnit>;
	/** Effective temperature. */
	temperature?: Quantity<TemperatureUnit>;
	/** Letter and subclass, such as "G2". */
	spectralType?: string;
	density?: Quantity<DensityUnit>;
	gravity?: Quantity<AccelerationUnit>;
	escapeVelocity?: Quantity<SpeedUnit>;
	coreMassFraction?: Decimal;
	waterFraction?: Decimal;
}
export type BulkField = "mass" | "radius" | "luminosity" | "temperature" | "spectralType" | "density" | "gravity" | "escapeVelocity" | "coreMassFraction" | "waterFraction";

export type OrbitField = "semiMajorAxis" | "period" | "eccentricity" | "periapsis" | "apoapsis";

/** An orbit: its shape is a solving group of two inputs; the angles and epoch are plain values. */
export interface OrbitDraft extends Pins<OrbitField> {
	semiMajorAxis?: Quantity<LengthUnit>;
	period?: Quantity<TimeUnit>;
	eccentricity?: Decimal;
	periapsis?: Quantity<LengthUnit>;
	apoapsis?: Quantity<LengthUnit>;
	/** Degrees, from the parent's equator for a moon, from the central body's equator otherwise. */
	inclination?: Decimal;
	ascendingNode?: Decimal;
	periapsisArgument?: Decimal;
	meanAnomaly?: Decimal;
	/** The instant, s, the mean anomaly and the prime meridian hold at; absent, t = 0. */
	epoch?: number;
}

export type SpinField = "period" | "solarDay";

/** Rotation: free rotation takes one of period and solarDay; locked and resonant take neither. */
export interface SpinDraft extends Pins<SpinField> {
	mode?: RotationMode;
	/** p rotations per q orbits, when resonant. */
	resonance?: { p: number; q: number };
	/** Sidereal rotation period. */
	period?: Quantity<TimeUnit>;
	/** Mean solar day, against the nearest luminous ancestor. */
	solarDay?: Quantity<TimeUnit>;
	/** A prograde solar day longer than the year: the body spins slower than it orbits. */
	slowBranch?: boolean;
	/** Degrees, 0 to 180; above 90 the rotation is retrograde. */
	axialTilt?: Decimal;
	/** Degrees: the true anomaly at the northern summer solstice, where the north pole leans most toward what the body orbits. */
	tiltDirection?: Decimal;
	/** Degrees: the prime meridian's angle east of the equinox at the spin epoch (the orbit's epoch, else t = 0). */
	primeMeridian?: Decimal;
}

export type ClimateField = "opticalDepth" | "surfaceTemperature" | "warming" | "greenhouseFactor";

/** The greenhouse solving group: one input. */
export interface ClimateDraft extends Pins<ClimateField> {
	opticalDepth?: Decimal;
	surfaceTemperature?: Quantity<TemperatureUnit>;
	/** Greenhouse warming ΔT, K. */
	warming?: Decimal;
	/** T_s / T_eq. */
	greenhouseFactor?: Decimal;
}

/** One gas of an atmosphere: a known id (GASES) or any name with its molar mass, g/mol. */
export interface GasShare {
	gas: string;
	/** Mole fraction, 0 to 1. */
	fraction: Decimal;
	molarMass?: Decimal;
}

export interface AtmosphereDraft {
	/** Surface pressure; terrestrial bodies only. */
	pressure?: Quantity<PressureUnit>;
	gases?: GasShare[];
	exobaseTemperature?: Quantity<TemperatureUnit>;
}

export interface BeltDraft {
	innerRadius: Quantity<LengthUnit>;
	outerRadius: Quantity<LengthUnit>;
	mass: Quantity<MassUnit>;
	composition: BeltComposition;
	thickness?: Quantity<LengthUnit>;
	inclination?: Decimal;
}

export interface TraitsDraft {
	habitable?: boolean;
	volcanic?: boolean;
	pulsar?: boolean;
	flareStar?: boolean;
	differentiated?: boolean;
}

/** A body's stored fields, without its header or article. */
export interface BodyDraft {
	name: string;
	aliases?: string[];
	class: BodyClass;
	subtype?: BodySubtype;
	/** Null for a system's central body. */
	parent: Uuid | null;
	origin?: FormationOrigin;
	handwave?: boolean;
	/** Composition notes, in words. */
	notes?: string;
	/** What the body looks like, in words. */
	appearance?: string;
	/** The system's age, on its central body only. */
	age?: Quantity<TimeUnit>;
	bulk?: BulkDraft;
	orbit?: OrbitDraft;
	spin?: SpinDraft;
	albedo?: Decimal;
	inertiaFactor?: Decimal;
	/** k₂/Q. */
	tidalResponse?: Decimal;
	magneticField?: Quantity<MagneticFieldUnit>;
	internalHeat?: Quantity<LuminosityUnit>;
	coreMass?: Quantity<MassUnit>;
	/** Bands and storms, in words. */
	features?: string;
	climate?: ClimateDraft;
	oceanCoverage?: Decimal;
	atmosphere?: AtmosphereDraft;
	/** [Fe/H], dex. */
	metallicity?: Decimal;
	variability?: Decimal;
	activityCycle?: { period?: Quantity<TimeUnit>; amplitude?: Decimal };
	coolingAge?: Quantity<TimeUnit>;
	blackHoleSpin?: Decimal;
	accretion?: { rate: Quantity<MassRateUnit>; efficiency?: Decimal };
	material?: MinorMaterial;
	axes?: { a: Quantity<LengthUnit>; b: Quantity<LengthUnit>; c: Quantity<LengthUnit> };
	/** The belt a minor body belongs to. */
	member?: Uuid;
	belt?: BeltDraft;
	traits?: TraitsDraft;
}

/**
 * Where a value comes from: pinned by the user, a stored default, or computed. A value that a
 * model would also give (radius from a mass fit, a star's luminosity) carries the model's value.
 */
export type ValueState = "pinned" | "default" | "derived";

export interface Value {
	/** SI. */
	value: number;
	state: ValueState;
	/** What the model gives, when the value is stored and a model also gives it. */
	model?: number;
}

/** Every number the solver gives, by id; the catalog describes each (catalog.ts). */
export type ValueId =
	// Core.
	| "mass"
	| "totalMass"
	| "radius"
	| "density"
	| "surfaceGravity"
	| "escapeVelocity"
	| "equatorialVelocity"
	| "flattening"
	| "equatorialRadius"
	| "polarRadius"
	| "inertiaFactor"
	| "spinMomentum"
	// Stars and remnants.
	| "luminosity"
	| "temperature"
	| "bolometricMagnitude"
	| "mainSequenceLifetime"
	| "age"
	| "habitableZoneInner"
	| "habitableZoneOuter"
	| "frostLine"
	| "metallicity"
	| "hydrogen"
	| "helium"
	| "metals"
	| "variability"
	| "activityPeriod"
	| "activityAmplitude"
	| "coolingAge"
	| "eventHorizon"
	| "photonSphere"
	| "isco"
	| "blackHoleSpin"
	| "accretionRate"
	| "accretionEfficiency"
	| "magneticField"
	// Giants.
	| "internalHeat"
	| "internalTemperature"
	| "coreMass"
	// Terrestrial bodies.
	| "coreMassFraction"
	| "waterFraction"
	| "albedo"
	| "pressure"
	| "meanMolarMass"
	| "airDensity"
	| "scaleHeight"
	| "exobaseTemperature"
	| "opticalDepth"
	| "surfaceTemperature"
	| "greenhouseWarming"
	| "greenhouseFactor"
	| "boilingPoint"
	| "oceanCoverage"
	| "tidalResponse"
	| "tidalHeating"
	| "tidalFlux"
	// Minor bodies.
	| "axisA"
	| "axisB"
	| "axisC"
	| "volume"
	| "spinLimit"
	| "activityDistance"
	// Orbits.
	| "semiMajorAxis"
	| "period"
	| "eccentricity"
	| "periapsis"
	| "apoapsis"
	| "inclination"
	| "ascendingNode"
	| "periapsisArgument"
	| "meanAnomaly"
	| "orbitalMomentum"
	| "synodicPeriod"
	| "hillRadius"
	| "rocheLimit"
	| "barycenterOffset"
	| "stableSatelliteLimit"
	| "flux"
	| "fluxEarth"
	| "equilibriumTemperature"
	| "decayRate"
	// Rotation.
	| "rotationPeriod"
	| "solarDay"
	| "axialTilt"
	| "tropics"
	| "polarCircles"
	| "synchronousOrbit"
	// Belts and rings.
	| "innerRadius"
	| "outerRadius"
	| "thickness"
	| "surfaceDensity"
	| "innerPeriod"
	| "outerPeriod";

export type LifeStage = "mainSequence" | "giantBranch" | "ended";
export type CompositionLabel = "iron" | "rocky" | "ocean" | "icy";
export type Trait = "tidallyLocked" | "resonance" | "tidallyHeated" | "differentiated" | "ringed" | "liquidWater" | "inHabitableZone" | "habitable" | "volcanic" | "captured" | "pulsar" | "flareStar" | "inflated" | "binaryLike";

export interface GasDerived {
	gas: string;
	label: string;
	fraction: number;
	/** Pa; null without a surface pressure. */
	partialPressure: number | null;
	/** Whether the body holds it for billions of years; null without the temperature or gravity to tell. */
	retained: boolean | null;
}

/** A resonance gap in a belt, from a massive sibling: p orbits of the belt per q of the sibling. */
export interface ResonanceGap {
	sibling: Uuid;
	p: number;
	q: number;
	/** m. */
	distance: number;
}

/** What follows from a body's stored values. Numbers are SI, by id; absent where they can't be computed. */
export interface BodyDerived {
	values: Partial<Record<ValueId, Value>>;
	/** Such as "G2 V", "DA" or "M4.5 III". */
	spectralType: string | null;
	/** Blackbody colour as #rrggbb. */
	color: string | null;
	lifeStage: LifeStage | null;
	compositionLabel: CompositionLabel | null;
	liquidWater: boolean | null;
	gases: GasDerived[];
	/** Sum of the gases' mole fractions. */
	gasTotal: number;
	resonances: ResonanceGap[];
	/** The two rotation periods, s, that fit a prograde solar day longer than the year; else null. */
	rotationChoices: { fast: number; slow: number } | null;
	traits: Trait[];
	/** The display names of periapsis and apoapsis, which follow the parent. */
	apsides: [string, string];
	/** Which way tides move the orbit: a prograde moon inside its parent's synchronous orbit spirals in. */
	decay: "inward" | "outward" | null;
	/** What an ended star becomes. */
	remnantFate: RemnantType | null;
	/** The nearest luminous ancestor, whose light the body gets. */
	light: Uuid | null;
}

export type BodyWarningCode =
	| "parentMissing"
	| "loop"
	| "groupIncomplete"
	| "groupOverdetermined"
	| "noSolution"
	| "heavierThanParent"
	| "insideParent"
	| "outsideHill"
	| "orbitsCross"
	| "impossibleComposition"
	| "moleFractions"
	| "unstable"
	| "insideRoche"
	| "crowded"
	| "binaryLike"
	| "decay"
	| "submoon"
	| "spinLimit"
	| "atmosphereEscapes"
	| "outOfRange"
	| "moonSystemHeavy"
	| "looksCaptured"
	| "wouldBeGiant"
	| "hotGiant"
	| "icyTooHot"
	| "habitableNoWater"
	| "starEnded"
	| "giantBranch"
	| "pinnedFar"
	| "ringRoche"
	| "shouldBeRound";

/** Errors break the model, warnings flag implausible setups, hints suggest. */
export type Severity = "error" | "warning" | "hint";

/** Shown, never stored (docs/astronomy/physics/validation.md). */
export interface BodyWarning {
	code: BodyWarningCode;
	severity: Severity;
	message: string;
	subjects: Uuid[];
	/** The value or input it concerns, such as "periapsis" or "bulk.radius". */
	field?: string;
}
