// Field help: docs/astronomy/field-help.md.
//
// What each value and editor field means, how it is found and where the relation comes from. The
// editor and the viewer show an entry when a field name is clicked; the wiki panel takes its
// labels from here. Formulas are LaTeX, as written in docs/astronomy/physics/README.md.
import type { ValueId } from "./types.js";

/**
 * How a value comes about, as the spec marks it: D, entered; Δ, derived; Δ*, derived unless
 * pinned, as one input of a solving group; O, optional, entered or left to a default.
 */
export type Provenance = "D" | "Δ" | "Δ*" | "O";

export interface Source {
	label: string;
	url: string;
}

export interface CatalogEntry {
	label: string;
	/** A symbol for the formula's legend, LaTeX. */
	symbol?: string;
	short: string;
	provenance: Provenance;
	/** LaTeX. */
	formula?: string;
	/** What the formula's symbols mean, plain text. */
	legend?: string;
	source?: Source;
}

const doi = (label: string, id: string): Source => ({ label, url: `https://doi.org/${id}` });
const wiki = (label: string, page: string): Source => ({ label: `Wikipedia: ${label}`, url: `https://en.wikipedia.org/wiki/${page}` });

export const SOURCES = {
	kepler: wiki("Kepler's laws", "Kepler%27s_laws_of_planetary_motion"),
	orbitalElements: wiki("Orbital elements", "Orbital_elements"),
	gravity: wiki("Surface gravity", "Surface_gravity"),
	escape: wiki("Escape velocity", "Escape_velocity"),
	density: wiki("Density", "Density"),
	stefanBoltzmann: wiki("Stefan–Boltzmann law", "Stefan%E2%80%93Boltzmann_law"),
	massLuminosity: wiki("Mass–luminosity relation", "Mass%E2%80%93luminosity_relation"),
	mainSequence: wiki("Main sequence", "Main_sequence"),
	stellarClass: wiki("Stellar classification", "Stellar_classification"),
	magnitude: wiki("Absolute magnitude", "Absolute_magnitude#Bolometric_magnitude"),
	metallicity: wiki("Metallicity", "Metallicity"),
	kopparapu: { label: "Kopparapu et al. 2014", url: "https://arxiv.org/abs/1404.5292" },
	hayashi: doi("Hayashi 1981", "10.1143/PTPS.70.35"),
	gough: doi("Gough 1981", "10.1007/BF00151270"),
	nauenberg: doi("Nauenberg 1972", "10.1086/151568"),
	mestel: doi("Mestel 1952", "10.1093/mnras/112.6.583"),
	kalirai: doi("Kalirai et al. 2008", "10.1086/527028"),
	bardeen: doi("Bardeen, Press & Teukolsky 1972", "10.1086/151796"),
	accretion: wiki("Accretion disk", "Accretion_disk"),
	chenKipping: doi("Chen & Kipping 2017", "10.3847/1538-4357/834/1/17"),
	burrowsLiebert: doi("Burrows & Liebert 1993", "10.1103/RevModPhys.65.301"),
	flattening: wiki("Flattening", "Flattening"),
	inertia: wiki("Moment of inertia factor", "Moment_of_inertia_factor"),
	fortney: doi("Fortney, Marley & Barnes 2007", "10.1086/512120"),
	greenhouse: wiki("Idealized greenhouse model", "Idealized_greenhouse_model"),
	scaleHeight: wiki("Scale height", "Scale_height"),
	escapeAtmosphere: wiki("Atmospheric escape", "Atmospheric_escape#Thermal_escape_mechanisms"),
	clausius: wiki("Clausius–Clapeyron relation", "Clausius%E2%80%93Clapeyron_relation"),
	peale: doi("Peale, Cassen & Reynolds 1979", "10.1126/science.203.4383.892"),
	albedo: wiki("Bond albedo", "Bond_albedo"),
	equilibrium: wiki("Planetary equilibrium temperature", "Planetary_equilibrium_temperature"),
	hill: wiki("Hill sphere", "Hill_sphere"),
	roche: wiki("Roche limit", "Roche_limit"),
	barycenter: wiki("Barycenter", "Barycenter_(astronomy)"),
	synchronous: wiki("Synchronous orbit", "Synchronous_orbit"),
	domingos: doi("Domingos, Winter & Yokoyama 2006", "10.1111/j.1365-2966.2006.11104.x"),
	angularMomentum: wiki("Specific relative angular momentum", "Specific_relative_angular_momentum"),
	synodic: wiki("Orbital period: synodic period", "Orbital_period#Synodic_period"),
	solarDay: wiki("Solar time", "Solar_time"),
	tilt: wiki("Axial tilt", "Axial_tilt"),
	tides: wiki("Tidal acceleration", "Tidal_acceleration"),
	spinBarrier: doi("Pravec & Harris 2000", "10.1006/icar.2000.6482"),
	comet: wiki("Comet", "Comet#Physical_characteristics"),
	ellipsoid: wiki("Ellipsoid", "Ellipsoid#Volume"),
	resonance: wiki("Orbital resonance", "Orbital_resonance"),
	kirkwood: wiki("Kirkwood gap", "Kirkwood_gap"),
	canupWard: doi("Canup & Ward 2006", "10.1038/nature04860"),
	kollmeier: doi("Kollmeier & Raymond 2019", "10.1093/mnrasl/sly219"),
	gladman: doi("Gladman 1993", "10.1006/icar.1993.1169"),
	planck: wiki("Planck's law", "Planck%27s_law"),
	wyman: { label: "Wyman, Sloan & Shirley 2013", url: "https://jcgt.org/published/0002/02/01/" },
	magneticField: wiki("Magnetosphere", "Magnetosphere"),
	variability: wiki("Variable star", "Variable_star"),
	activity: wiki("Solar cycle", "Solar_cycle"),
	molarMass: wiki("Molar mass", "Molar_mass#Average_molar_mass_of_mixtures"),
	water: wiki("Phase diagram of water", "Water_(data_page)#Phase_diagram"),
	ocean: wiki("Ocean planet", "Ocean_world"),
	belt: wiki("Asteroid belt", "Asteroid_belt"),
	ring: wiki("Ring system", "Ring_system"),
} as const satisfies Record<string, Source>;

const S = SOURCES;

/** Every derived value. */
export const VALUE_CATALOG: Record<ValueId, CatalogEntry> = {
	// Core.
	mass: { label: "Mass", symbol: "M", short: "How much matter the body holds.", provenance: "Δ*", formula: "M = \\rho\\,\\tfrac{4}{3}\\pi R^3", legend: "ρ density, R mean radius. Pinned directly, or solved from the other bulk values.", source: S.density },
	totalMass: { label: "System mass", short: "The body's mass with everything that orbits it.", provenance: "Δ", formula: "M_{tot} = M + \\sum_i M_{tot,i}", legend: "Summed over the bodies that orbit it." },
	radius: { label: "Radius", symbol: "R", short: "The mean radius. Pinned, or found from the class's mass–radius model.", provenance: "Δ*", formula: "R = \\left(\\frac{3M}{4\\pi\\rho}\\right)^{1/3}", legend: "M mass, ρ density.", source: S.density },
	density: { label: "Density", symbol: "\\rho", short: "Mean density.", provenance: "Δ*", formula: "\\rho = \\frac{3M}{4\\pi R^3}", legend: "M mass, R mean radius.", source: S.density },
	surfaceGravity: { label: "Surface gravity", symbol: "g", short: "The pull of gravity at the mean radius, without rotation.", provenance: "Δ*", formula: "g = \\frac{GM}{R^2}", legend: "G gravitational constant, M mass, R radius.", source: S.gravity },
	escapeVelocity: { label: "Escape velocity", symbol: "v_{esc}", short: "The speed needed to leave the surface for good, ignoring air.", provenance: "Δ*", formula: "v_{esc} = \\sqrt{\\frac{2GM}{R}}", legend: "G gravitational constant, M mass, R radius.", source: S.escape },
	equatorialVelocity: { label: "Equatorial velocity", symbol: "v_{eq}", short: "How fast the equator moves as the body turns.", provenance: "Δ", formula: "v_{eq} = \\frac{2\\pi R}{P_{rot}}", legend: "R radius, P_rot sidereal rotation period." },
	flattening: { label: "Flattening", symbol: "f", short: "How much rotation squashes the body: 0 is a sphere.", provenance: "Δ", formula: "q = \\frac{\\omega^2 R^3}{GM} \\qquad f \\approx \\frac{\\tfrac{5}{2}q}{1 + \\tfrac{25}{4}\\left(1 - \\tfrac{3}{2}k\\right)^2}", legend: "ω = 2π/P_rot, R radius, M mass, k moment of inertia factor (Darwin–Radau).", source: S.flattening },
	equatorialRadius: { label: "Equatorial radius", short: "The radius at the equator, from the mean radius and the flattening.", provenance: "Δ", formula: "R_{eq} = R\\left(1 + \\tfrac{f}{3}\\right)", legend: "R mean radius, f flattening.", source: S.flattening },
	polarRadius: { label: "Polar radius", short: "The radius at the poles, from the mean radius and the flattening.", provenance: "Δ", formula: "R_{pol} = R\\left(1 - \\tfrac{2f}{3}\\right)", legend: "R mean radius, f flattening.", source: S.flattening },
	inertiaFactor: { label: "Moment of inertia factor", symbol: "k", short: "How concentrated the mass is toward the center: 0.4 for a uniform sphere, less with a dense core.", provenance: "O", formula: "k \\approx 0.4 - 0.24\\,\\mathrm{CMF}", legend: "For terrestrial bodies by core mass fraction; giants take 0.25, ice giants 0.22.", source: S.inertia },
	spinMomentum: { label: "Spin angular momentum", short: "The angular momentum of the body's rotation. Shown only.", provenance: "Δ", formula: "L_{spin} = k\\,m R^2\\,\\frac{2\\pi}{P_{rot}}", legend: "k moment of inertia factor, m mass, R radius, P_rot rotation period.", source: S.inertia },
	// Stars and remnants.
	luminosity: { label: "Luminosity", symbol: "L", short: "Total power radiated. Can be entered as an absolute bolometric magnitude.", provenance: "Δ*", formula: "L \\approx \\begin{cases} 0.23\\,M^{2.3} & M < 0.43 \\\\ M^{4} & 0.43 \\le M < 2 \\\\ 1.4\\,M^{3.5} & 2 \\le M < 55 \\\\ 32000\\,M & M \\ge 55 \\end{cases}", legend: "Main-sequence fit in solar units; with two of L, R and T pinned it follows the Stefan–Boltzmann law instead.", source: S.massLuminosity },
	temperature: { label: "Effective temperature", symbol: "T_{eff}", short: "The temperature of a blackbody radiating the same power from the same surface.", provenance: "Δ*", formula: "T_{eff} = \\left(\\frac{L}{4\\pi R^2 \\sigma}\\right)^{1/4}", legend: "L luminosity, R radius, σ Stefan–Boltzmann constant. Giants: T_eff = (T_eq⁴ + T_int⁴)^¼.", source: S.stefanBoltzmann },
	bolometricMagnitude: { label: "Bolometric magnitude", symbol: "M_{bol}", short: "The luminosity on the magnitude scale; smaller is brighter.", provenance: "Δ", formula: "M_{bol} = 4.74 - 2.5\\log_{10}\\frac{L}{L_\\odot}", legend: "L luminosity; the Sun is 4.74.", source: S.magnitude },
	mainSequenceLifetime: { label: "Main-sequence lifetime", symbol: "t_{MS}", short: "How long the star burns hydrogen in its core.", provenance: "Δ", formula: "t_{MS} \\approx 10\\,\\mathrm{Gyr} \\times \\frac{M}{L}", legend: "M and L in solar units.", source: S.mainSequence },
	age: { label: "System age", short: "Set on the system's central body; every body in the system shares it.", provenance: "D", formula: "L(t) = \\frac{L_{now}}{1 + \\tfrac{2}{5}\\left(1 - t/t_{now}\\right)}", legend: "Stars brighten as they age: the Sun began at about 70 % of today's luminosity.", source: S.gough },
	habitableZoneInner: { label: "Habitable zone, inner edge", short: "Closer than this, a planet like Earth loses its water to a runaway greenhouse.", provenance: "Δ", formula: "S_{eff} = S_{eff\\odot} + aT_\\star + bT_\\star^2 + cT_\\star^3 + dT_\\star^4 \\qquad d_{HZ} = \\sqrt{\\frac{L/L_\\odot}{S_{eff}}}\\ \\mathrm{AU}", legend: "T⋆ = T_eff − 5780 K, valid 2,600–7,200 K; outside that, d ≈ √(L/1.1) AU.", source: S.kopparapu },
	habitableZoneOuter: { label: "Habitable zone, outer edge", short: "Farther than this, even a thick CO₂ atmosphere can't keep water liquid.", provenance: "Δ", formula: "d_{HZ} = \\sqrt{\\frac{L/L_\\odot}{S_{eff}}}\\ \\mathrm{AU}", legend: "Maximum-greenhouse limit; outside 2,600–7,200 K, d ≈ √(L/0.53) AU.", source: S.kopparapu },
	frostLine: { label: "Frost line", short: "Where water froze when the planets formed; giants and icy bodies formed beyond it.", provenance: "Δ", formula: "d_{frost} \\approx 2.7\\,\\mathrm{AU} \\times \\sqrt{L}", legend: "L in solar luminosities.", source: S.hayashi },
	metallicity: { label: "Metallicity", symbol: "[\\mathrm{Fe/H}]", short: "Heavy elements relative to the Sun, in dex: 0 is solar. Can be entered as X, Y and Z.", provenance: "O", formula: "Z = 0.0134 \\times 10^{[\\mathrm{Fe/H}]} \\qquad Y = 0.248 + 1.5Z \\qquad X = 1 - Y - Z", legend: "X, Y and Z are mass fractions of hydrogen, helium and metals.", source: S.metallicity },
	hydrogen: { label: "Hydrogen fraction", symbol: "X", short: "Mass fraction of hydrogen.", provenance: "Δ", formula: "X = 1 - Y - Z", source: S.metallicity },
	helium: { label: "Helium fraction", symbol: "Y", short: "Mass fraction of helium.", provenance: "Δ", formula: "Y = 0.248 + 1.5Z", source: S.metallicity },
	metals: { label: "Metal fraction", symbol: "Z", short: "Mass fraction of everything heavier than helium.", provenance: "Δ", formula: "Z = 0.0134 \\times 10^{[\\mathrm{Fe/H}]}", source: S.metallicity },
	variability: { label: "Variability", short: "How much the star's brightness varies, as a fraction.", provenance: "O", source: S.variability },
	activityPeriod: { label: "Activity cycle", short: "The length of the star's magnetic activity cycle; the Sun's is about 11 years.", provenance: "O", source: S.activity },
	activityAmplitude: { label: "Activity amplitude", short: "How much the luminosity changes over the activity cycle, as a fraction.", provenance: "O", source: S.activity },
	coolingAge: { label: "Cooling age", symbol: "t_{cool}", short: "How long the white dwarf has been cooling: the system's age less its progenitor's lifetime, unless entered.", provenance: "O", formula: "L \\approx \\left(\\frac{8.8\\times10^{6}\\,M^{5/7}}{t_{cool}}\\right)^{7/5}", legend: "Mestel cooling, solar units, t in years.", source: S.mestel },
	eventHorizon: { label: "Event horizon", symbol: "r_+", short: "Nothing inside escapes, light included.", provenance: "Δ", formula: "r_s = \\frac{2GM}{c^2} \\qquad r_+ = \\frac{GM}{c^2}\\left(1 + \\sqrt{1 - a_*^2}\\right)", legend: "M mass, c speed of light, a* spin.", source: S.bardeen },
	photonSphere: { label: "Photon sphere", symbol: "r_{ph}", short: "Where light can circle the black hole.", provenance: "Δ", formula: "r_{ph} = 1.5\\,r_s", legend: "Without spin; spin moves the prograde orbit inward.", source: S.bardeen },
	isco: { label: "Innermost stable orbit", symbol: "r_{ISCO}", short: "No circular orbit inside this is stable; matter plunges in.", provenance: "Δ", formula: "r_{ISCO} = 3\\,r_s", legend: "Without spin; at maximum spin the prograde orbit reaches r_s/2.", source: S.bardeen },
	blackHoleSpin: { label: "Spin", symbol: "a_*", short: "Dimensionless spin, from 0 (still) to just below 1 (maximal).", provenance: "O", source: S.bardeen },
	accretionRate: { label: "Accretion rate", symbol: "\\dot{M}", short: "How fast matter falls in.", provenance: "O", source: S.accretion },
	accretionEfficiency: { label: "Accretion efficiency", symbol: "\\eta", short: "The share of infalling rest mass turned into light.", provenance: "O", formula: "L_{acc} = \\eta\\,\\dot{M}c^2", legend: "About 0.06 without spin to 0.42 at maximum spin.", source: S.accretion },
	magneticField: { label: "Magnetic field", short: "Surface field strength.", provenance: "O", source: S.magneticField },
	// Giants.
	internalHeat: { label: "Internal heat", symbol: "L_{int}", short: "Heat leaking out from formation and contraction. Rough; ice giants vary too much to model.", provenance: "O", formula: "L_{int} \\approx 3.3\\times10^{17}\\,\\mathrm{W} \\left(\\frac{M}{M_J}\\right)^{2.64}\\left(\\frac{t}{4.6\\,\\mathrm{Gyr}}\\right)^{-1.3}", legend: "Burrows & Liebert scaling anchored to Jupiter.", source: S.burrowsLiebert },
	internalTemperature: { label: "Internal temperature", symbol: "T_{int}", short: "The temperature the internal heat alone would give.", provenance: "Δ", formula: "T_{int} = \\left(\\frac{L_{int}}{4\\pi R^2\\sigma}\\right)^{1/4}", source: S.stefanBoltzmann },
	coreMass: { label: "Core mass", short: "Mass of the rocky and icy core.", provenance: "O" },
	// Terrestrial.
	coreMassFraction: { label: "Core mass fraction", symbol: "\\mathrm{CMF}", short: "The share of the mass in the iron core: Earth 0.325, Mercury about 0.7.", provenance: "Δ*", formula: "\\mathrm{CMF} = 1 - \\frac{R - (0.0975x^2 + 0.4938x + 0.7932)}{0.0592x^2 + 0.2337x + 0.3102}", legend: "R in Earth radii, x = log₁₀ M in Earth masses.", source: S.fortney },
	waterFraction: { label: "Water fraction", symbol: "W", short: "The share of the mass in water and ice.", provenance: "Δ*", formula: "R = (0.0912W + 0.1603)x^2 + (0.3330W + 0.7387)x + (0.4639W + 1.1193)", legend: "R in Earth radii, x = log₁₀ M in Earth masses.", source: S.fortney },
	albedo: { label: "Bond albedo", symbol: "A", short: "The share of starlight reflected: 0.3 for Earth.", provenance: "O", source: S.albedo },
	pressure: { label: "Surface pressure", symbol: "P", short: "Air pressure at the surface. Zero means airless.", provenance: "D", formula: "P(z) = P\\,e^{-z/H}", legend: "Pressure falls with altitude z over the scale height H.", source: S.scaleHeight },
	meanMolarMass: { label: "Mean molar mass", symbol: "\\mu", short: "Average mass of a mole of air.", provenance: "Δ", formula: "\\mu = \\sum_i x_i\\,\\mu_i", legend: "x_i mole fraction of gas i, μ_i its molar mass.", source: S.molarMass },
	airDensity: { label: "Air density", symbol: "\\rho_{air}", short: "Density of the air at the surface.", provenance: "Δ", formula: "\\rho_{air} = \\frac{P\\mu}{R_{gas}T_s}", legend: "P pressure, μ mean molar mass, R_gas gas constant, T_s surface temperature.", source: S.scaleHeight },
	scaleHeight: { label: "Scale height", symbol: "H", short: "The rise over which pressure falls by a factor of e.", provenance: "Δ", formula: "H = \\frac{R_{gas}T_s}{\\mu g}", legend: "R_gas gas constant, T_s surface temperature, μ mean molar mass, g gravity.", source: S.scaleHeight },
	exobaseTemperature: { label: "Exobase temperature", symbol: "T_{exo}", short: "Temperature at the top of the atmosphere, where gas escapes. Twice the surface temperature unless entered.", provenance: "O", formula: "\\bar{v}_i = \\sqrt{\\frac{8kT_{exo}}{\\pi m_i}} \\qquad \\bar{v}_i < \\tfrac{1}{6}v_{esc}", legend: "A gas is kept for billions of years when its mean thermal speed stays below a sixth of escape velocity.", source: S.escapeAtmosphere },
	opticalDepth: { label: "Optical depth", symbol: "\\tau", short: "How opaque the air is to heat radiation; one input of the greenhouse group.", provenance: "Δ*", formula: "\\tau = \\tfrac{4}{3}\\left(\\phi^4 - 1\\right)", legend: "φ greenhouse factor. Earth is about 0.83.", source: S.greenhouse },
	surfaceTemperature: { label: "Surface temperature", symbol: "T_s", short: "Average temperature at the surface.", provenance: "Δ*", formula: "T_s = T_{eq}\\left(1 + \\tfrac{3}{4}\\tau\\right)^{1/4}", legend: "Gray atmosphere, Eddington approximation. T_eq equilibrium temperature, τ optical depth.", source: S.greenhouse },
	greenhouseWarming: { label: "Greenhouse warming", symbol: "\\Delta T", short: "How much warmer the surface is than the equilibrium temperature.", provenance: "Δ*", formula: "\\Delta T = T_s - T_{eq}", source: S.greenhouse },
	greenhouseFactor: { label: "Greenhouse factor", symbol: "\\phi", short: "Surface temperature over equilibrium temperature.", provenance: "Δ*", formula: "\\phi = \\frac{T_s}{T_{eq}} = \\left(1 + \\tfrac{3}{4}\\tau\\right)^{1/4}", source: S.greenhouse },
	boilingPoint: { label: "Boiling point", symbol: "T_{boil}", short: "Where water boils at the surface pressure, capped at the critical point.", provenance: "Δ", formula: "T_{boil} = \\left(\\frac{1}{373.15} - \\frac{R_{gas}\\ln(P/101325)}{\\Delta H_{vap}}\\right)^{-1}", legend: "ΔH_vap = 40,660 J/mol. Liquid water needs P above 611.7 Pa and T_s between 273 K and T_boil.", source: S.clausius },
	oceanCoverage: { label: "Ocean coverage", short: "The share of the surface under water.", provenance: "O", source: S.ocean },
	tidalResponse: { label: "Tidal response", symbol: "k_2/Q", short: "How strongly the body deforms and dissipates under tides.", provenance: "O", source: S.peale },
	tidalHeating: { label: "Tidal heating", symbol: "\\dot{E}_{tide}", short: "Heat raised by tides on an eccentric orbit.", provenance: "Δ", formula: "\\dot{E}_{tide} = \\frac{21}{2}\\,\\frac{k_2}{Q}\\,\\frac{G M^2 R^5 n\\, e^2}{a^6}", legend: "M parent's mass, R the body's radius, n = 2π/T_orb, e eccentricity, a semi-major axis.", source: S.peale },
	tidalFlux: { label: "Tidal heat flux", symbol: "F_{tide}", short: "Tidal heating per square metre of surface. Above 0.04 W/m², the body is tidally heated.", provenance: "Δ", formula: "F_{tide} = \\frac{\\dot{E}_{tide}}{4\\pi R^2}", source: S.peale },
	// Minor bodies.
	axisA: { label: "Longest semi-axis", symbol: "a", short: "The longest of the three semi-axes.", provenance: "D", source: S.ellipsoid },
	axisB: { label: "Middle semi-axis", symbol: "b", short: "The middle semi-axis.", provenance: "D", source: S.ellipsoid },
	axisC: { label: "Shortest semi-axis", symbol: "c", short: "The shortest semi-axis.", provenance: "D", source: S.ellipsoid },
	volume: { label: "Volume", symbol: "V", short: "Volume of the triaxial ellipsoid.", provenance: "Δ", formula: "V = \\tfrac{4}{3}\\pi abc \\qquad R_{mean} = (abc)^{1/3} \\qquad M = \\rho V", source: S.ellipsoid },
	spinLimit: { label: "Spin limit", symbol: "P_{min}", short: "A rubble pile spinning faster than this flies apart.", provenance: "Δ", formula: "P_{min} = \\sqrt{\\frac{3\\pi}{G\\rho}}", legend: "About 2.3 hours at 2,000 kg/m³.", source: S.spinBarrier },
	activityDistance: { label: "Activity distance", short: "Within this distance of its star a comet's ice sublimates into a coma and tail.", provenance: "Δ", formula: "d_{active} \\approx 3\\,\\mathrm{AU}\\times\\sqrt{L}", legend: "L in solar luminosities.", source: S.comet },
	// Orbits.
	semiMajorAxis: { label: "Semi-major axis", symbol: "a", short: "Half the orbit's longest diameter: the mean distance.", provenance: "Δ*", formula: "a = \\left(\\frac{G(M+m)\\,T_{orb}^2}{4\\pi^2}\\right)^{1/3}", legend: "Any two of a, T_orb, e, r_peri and r_apo fix the orbit, except a with T_orb.", source: S.kepler },
	period: { label: "Orbital period", symbol: "T_{orb}", short: "The time to go once around the parent.", provenance: "Δ*", formula: "T_{orb} = 2\\pi\\sqrt{\\frac{a^3}{G(M+m)}}", legend: "a semi-major axis, M parent's mass, m own mass.", source: S.kepler },
	eccentricity: { label: "Eccentricity", symbol: "e", short: "How elongated the orbit is: 0 is a circle.", provenance: "Δ*", formula: "e = \\frac{r_{apo} - r_{peri}}{r_{apo} + r_{peri}}", source: S.orbitalElements },
	periapsis: { label: "Periapsis", symbol: "r_{peri}", short: "The nearest distance to the parent.", provenance: "Δ*", formula: "r_{peri} = a(1-e)", source: S.orbitalElements },
	apoapsis: { label: "Apoapsis", symbol: "r_{apo}", short: "The farthest distance from the parent.", provenance: "Δ*", formula: "r_{apo} = a(1+e)", source: S.orbitalElements },
	inclination: { label: "Inclination", symbol: "i", short: "Tilt of the orbit against the parent's equator. Above 90° the orbit is retrograde.", provenance: "O", source: S.orbitalElements },
	ascendingNode: { label: "Longitude of ascending node", symbol: "\\Omega", short: "Where the orbit crosses the parent's equator going north, from the equinox.", provenance: "O", source: S.orbitalElements },
	periapsisArgument: { label: "Argument of periapsis", symbol: "\\omega", short: "Angle from the ascending node to the periapsis.", provenance: "O", source: S.orbitalElements },
	meanAnomaly: { label: "Mean anomaly at epoch", symbol: "M_0", short: "Where the body is on its orbit at the epoch, as a fraction of the period in degrees.", provenance: "O", formula: "E - e\\sin E = M", legend: "Kepler's equation gives the position at any time.", source: S.orbitalElements },
	orbitalMomentum: { label: "Orbital angular momentum", short: "Angular momentum of the orbit. Shown only.", provenance: "Δ", formula: "L_{orb} = \\frac{mM}{M+m}\\sqrt{G(M+m)\\,a\\,(1-e^2)}", source: S.angularMomentum },
	synodicPeriod: { label: "Synodic period", short: "The time between alignments with the parent and its light: the month for a moon.", provenance: "Δ", formula: "\\frac{1}{T_{syn}} = \\left|\\frac{1}{T_1} - \\frac{1}{T_2}\\right|", legend: "T₁ the body's period, T₂ its parent's.", source: S.synodic },
	hillRadius: { label: "Hill radius", symbol: "r_H", short: "Within this the body's gravity holds its own moons.", provenance: "Δ", formula: "r_H \\approx a(1-e)\\sqrt[3]{\\frac{m}{3M}}", source: S.hill },
	rocheLimit: { label: "Roche limit", symbol: "d_{Roche}", short: "Inside this the parent's tides tear the body apart.", provenance: "Δ", formula: "d_{Roche} \\approx 2.44\\,R\\left(\\frac{\\rho}{\\rho_s}\\right)^{1/3}", legend: "R and ρ the parent's radius and density, ρ_s the body's density; 1.26 in place of 2.44 for rigid bodies.", source: S.roche },
	barycenterOffset: { label: "Barycenter offset", symbol: "d_{bary}", short: "How far from the parent's center the pair's center of mass lies.", provenance: "Δ", formula: "d_{bary} = a\\,\\frac{m}{M+m}", source: S.barycenter },
	stableSatelliteLimit: { label: "Stable moon limit", symbol: "a_{crit}", short: "Moons beyond this are stripped over time.", provenance: "Δ", formula: "a_{crit} \\approx 0.4895\\,r_H\\,(1 - 1.0305e_p - 0.2738e_s)", legend: "Prograde; 0.9309 r_H (1 − 1.0764 e_p − 0.9812 e_s) for retrograde moons.", source: S.domingos },
	flux: { label: "Stellar flux", symbol: "S", short: "Starlight received per square metre, averaged over the orbit.", provenance: "Δ", formula: "S = \\frac{L}{4\\pi a^2\\sqrt{1-e^2}}", legend: "For a moon, a and e are its planet's.", source: S.equilibrium },
	fluxEarth: { label: "Insolation", short: "Stellar flux relative to what Earth receives.", provenance: "Δ", formula: "S / S_\\oplus", legend: "S⊕ = 1361 W/m².", source: S.equilibrium },
	equilibriumTemperature: { label: "Equilibrium temperature", symbol: "T_{eq}", short: "The temperature the body would settle at with no greenhouse.", provenance: "Δ", formula: "T_{eq} = \\left(\\frac{S(1-A)}{f\\sigma}\\right)^{1/4}", legend: "A Bond albedo; f = 4 when heat spreads around the body, 2 for the day side of a locked airless one.", source: S.equilibrium },
	decayRate: { label: "Tidal drift", short: "How fast tides move the orbit in or out.", provenance: "Δ", formula: "\\frac{da}{dt} = \\pm 3\\,\\frac{k_2}{Q}\\,\\frac{m}{M}\\left(\\frac{R}{a}\\right)^5 n a", legend: "k₂/Q and R the parent's, n mean motion. Inward inside the synchronous orbit or when retrograde.", source: S.tides },
	// Rotation.
	rotationPeriod: { label: "Rotation period", symbol: "P_{rot}", short: "The sidereal day: one turn against the stars.", provenance: "Δ*", formula: "P_{rot} = \\frac{q}{p}\\,T_{orb}", legend: "When locked (1:1) or in a p:q resonance; otherwise pinned, or found from the solar day.", source: S.solarDay },
	solarDay: { label: "Solar day", symbol: "T_{sol}", short: "Noon to noon. For a moon, measured against its planet's year.", provenance: "Δ*", formula: "\\frac{1}{T_{sol}} = \\left|\\frac{1}{P_{rot}} \\mp \\frac{1}{T_{orb}}\\right|", legend: "Minus when prograde, plus when retrograde (tilt above 90°). T_orb is the year of the body's light.", source: S.solarDay },
	axialTilt: { label: "Axial tilt", symbol: "\\varepsilon", short: "Angle between the north pole and the orbit's normal, 0–180°. Above 90° the body spins backward.", provenance: "O", source: S.tilt },
	tropics: { label: "Tropics", symbol: "\\phi_{tropic}", short: "Latitude within which the light can be straight overhead.", provenance: "Δ", formula: "\\phi_{tropic} = \\varepsilon", legend: "For tilt above 90°, use 180° − ε.", source: S.tilt },
	polarCircles: { label: "Polar circles", symbol: "\\phi_{polar}", short: "Latitude beyond which the light can stay up, or down, all day.", provenance: "Δ", formula: "\\phi_{polar} = 90^\\circ - \\varepsilon", legend: "For tilt above 90°, use 180° − ε.", source: S.tilt },
	synchronousOrbit: { label: "Synchronous orbit", symbol: "r_{sync}", short: "Where a moon's orbit keeps pace with this body's rotation.", provenance: "Δ", formula: "r_{sync} = \\sqrt[3]{\\frac{G m P_{rot}^2}{4\\pi^2}}", source: S.synchronous },
	// Belts.
	innerRadius: { label: "Inner radius", short: "Where the belt or ring begins.", provenance: "D", source: S.belt },
	outerRadius: { label: "Outer radius", short: "Where the belt or ring ends.", provenance: "D", source: S.belt },
	thickness: { label: "Thickness", short: "Vertical thickness of the belt or ring.", provenance: "O", source: S.ring },
	surfaceDensity: { label: "Surface density", symbol: "\\Sigma", short: "Mass per unit area of the disc.", provenance: "Δ", formula: "\\Sigma = \\frac{M_{belt}}{\\pi\\left(r_{out}^2 - r_{in}^2\\right)}", source: S.belt },
	innerPeriod: { label: "Inner edge period", short: "The orbital period at the inner edge.", provenance: "Δ", formula: "T = 2\\pi\\sqrt{\\frac{r_{in}^3}{GM}}", source: S.kepler },
	outerPeriod: { label: "Outer edge period", short: "The orbital period at the outer edge.", provenance: "Δ", formula: "T = 2\\pi\\sqrt{\\frac{r_{out}^3}{GM}}", source: S.kepler },
};

/** Editor fields that aren't values themselves, keyed by their path in the stored body. */
export const FIELD_CATALOG: Record<string, CatalogEntry> = {
	name: { label: "Name", short: "What the body is called.", provenance: "D" },
	class: { label: "Class", short: "Star, stellar remnant, giant, terrestrial body, minor body, or belt and ring. It decides which fields the body has.", provenance: "D" },
	subtype: { label: "Subtype", short: "The kind within the class, which picks its models.", provenance: "D" },
	parent: { label: "Orbits", short: "The body this one orbits. The system's central body orbits nothing.", provenance: "D" },
	origin: { label: "Origin", short: "How the body came to be here: native, captured, impact, accreted or artificial. Artificial bodies get no warnings.", provenance: "O", source: S.canupWard },
	handwave: { label: "Handwave", short: "Story over physics: the body gets no warnings or hints, only errors.", provenance: "O" },
	notes: { label: "Composition notes", short: "Free text about what the body is made of.", provenance: "O" },
	appearance: { label: "Appearance", short: "Free text about how the body looks.", provenance: "O" },
	features: { label: "Features", short: "Free text about a giant's bands, storms and spots.", provenance: "O" },
	"bulk.spectralType": { label: "Spectral type", short: "Letter and subclass, such as G2. Pinning it sets the temperature from the class's band.", provenance: "Δ*", formula: "T_{eff} \\approx 5772\\,\\mathrm{K} \\times L^{1/4} R^{-1/2}", legend: "In solar units. Classes run O B A F G K M, and L T Y for brown dwarfs below 2,400 K.", source: S.stellarClass },
	color: { label: "Colour", short: "The colour of a blackbody at the effective temperature.", provenance: "Δ", formula: "B_\\lambda(T) = \\frac{2hc^2}{\\lambda^5}\\,\\frac{1}{e^{hc/(\\lambda k T)} - 1}", legend: "Integrated against the CIE 1931 colour-matching functions, then converted to sRGB.", source: S.wyman },
	lifeStage: { label: "Life stage", short: "Main sequence while younger than the lifetime, giant branch to about 1.15 lifetimes, then ended.", provenance: "Δ", source: S.mainSequence },
	compositionLabel: { label: "Composition", short: "Iron world above CMF 0.6; icy above 10 % water with a frozen surface; ocean world with water that can be liquid; otherwise rocky.", provenance: "Δ", source: S.fortney },
	"orbit.epoch": { label: "Epoch", short: "The instant the mean anomaly and the prime meridian hold at.", provenance: "O", source: S.orbitalElements },
	"spin.mode": { label: "Rotation", short: "Free, tidally locked (one face to the parent), or in a p:q spin–orbit resonance like Mercury's 3:2.", provenance: "O", source: S.tides },
	"spin.resonance": { label: "Resonance", short: "p rotations per q orbits.", provenance: "O", formula: "P_{rot} = \\frac{q}{p}\\,T_{orb}", source: S.resonance },
	"spin.slowBranch": { label: "Which rotation", short: "A prograde solar day longer than the year fits two rotation periods, one faster than the orbit and one slower.", provenance: "O", formula: "\\frac{1}{P_{rot}} = \\frac{1}{T_{orb}} - \\frac{1}{T_{sol}}", source: S.solarDay },
	"spin.tiltDirection": { label: "Tilt direction", short: "Where on its orbit (true anomaly) the north pole leans most toward the parent: the northern solstice.", provenance: "O", source: S.tilt },
	"spin.primeMeridian": { label: "Prime meridian", short: "The angle of longitude 0 from the equinox at the epoch.", provenance: "O" },
	"atmosphere.gases": { label: "Gases", short: "Mole fractions of the air; they must add up to 100 %. Light gases on warm, small bodies escape.", provenance: "O", formula: "P_i = x_i P", source: S.molarMass },
	material: { label: "Material", short: "Comet, carbonaceous, stony or metallic: sets the default density.", provenance: "O" },
	"belt.composition": { label: "Composition", short: "Ice, carbonaceous, rock, metal or mixed: sets the particles' density for the Roche limit.", provenance: "D", source: S.ring },
	"belt.mass": { label: "Mass", short: "Total mass of the belt or ring.", provenance: "D", source: S.belt },
	"belt.inclination": { label: "Inclination", short: "Tilt of the belt against the parent's equator.", provenance: "O" },
	resonances: { label: "Resonance gaps", short: "Where massive siblings clear gaps: p orbits of belt material per q of the sibling.", provenance: "Δ", formula: "a_{p:q} = a_s\\left(\\frac{q}{p}\\right)^{2/3}", legend: "Jupiter's 3:1 gives the Kirkwood gap at 2.5 AU.", source: S.kirkwood },
	"traits.habitable": { label: "Habitable", short: "The story says it is: shown as a trait; a hint follows if liquid water isn't possible.", provenance: "O" },
	"traits.volcanic": { label: "Volcanic", short: "The story says it is: shown as a trait.", provenance: "O" },
	"traits.pulsar": { label: "Pulsar", short: "The neutron star's beams sweep past us.", provenance: "O" },
	"traits.flareStar": { label: "Flare star", short: "Prone to sudden flares. M dwarfs are by default.", provenance: "O" },
	"traits.differentiated": { label: "Differentiated", short: "Separated into core, mantle and crust. Bodies above 200 km radius are by default.", provenance: "O" },
	traits: { label: "Traits", short: "Tags derived from the numbers, plus the ones the story sets.", provenance: "Δ" },
	crowded: { label: "Crowded", short: "Neighbours closer than about 10 mutual Hill radii tend to destabilize.", provenance: "Δ", formula: "r_{H,m} = \\left(\\frac{m_1 + m_2}{3M}\\right)^{1/3}\\frac{a_1 + a_2}{2} \\qquad \\Delta = \\frac{a_2 - a_1}{r_{H,m}} \\ge 10", source: S.gladman },
	submoon: { label: "Submoons", short: "Moons of moons survive only around large moons far from their planet.", provenance: "Δ", source: S.kollmeier },
};

/** The stored path of each solving-group input or optional value, to its value. */
export const FIELD_VALUES: Record<string, ValueId> = {
	"bulk.mass": "mass",
	"bulk.radius": "radius",
	"bulk.luminosity": "luminosity",
	"bulk.temperature": "temperature",
	"bulk.density": "density",
	"bulk.gravity": "surfaceGravity",
	"bulk.escapeVelocity": "escapeVelocity",
	"bulk.coreMassFraction": "coreMassFraction",
	"bulk.waterFraction": "waterFraction",
	"orbit.semiMajorAxis": "semiMajorAxis",
	"orbit.period": "period",
	"orbit.eccentricity": "eccentricity",
	"orbit.periapsis": "periapsis",
	"orbit.apoapsis": "apoapsis",
	"orbit.inclination": "inclination",
	"orbit.ascendingNode": "ascendingNode",
	"orbit.periapsisArgument": "periapsisArgument",
	"orbit.meanAnomaly": "meanAnomaly",
	"spin.period": "rotationPeriod",
	"spin.solarDay": "solarDay",
	"spin.axialTilt": "axialTilt",
	"climate.opticalDepth": "opticalDepth",
	"climate.surfaceTemperature": "surfaceTemperature",
	"climate.warming": "greenhouseWarming",
	"climate.greenhouseFactor": "greenhouseFactor",
	"atmosphere.pressure": "pressure",
	"atmosphere.exobaseTemperature": "exobaseTemperature",
	"activityCycle.period": "activityPeriod",
	"activityCycle.amplitude": "activityAmplitude",
	"accretion.rate": "accretionRate",
	"accretion.efficiency": "accretionEfficiency",
	"axes.a": "axisA",
	"axes.b": "axisB",
	"axes.c": "axisC",
	"belt.innerRadius": "innerRadius",
	"belt.outerRadius": "outerRadius",
	"belt.thickness": "thickness",
	age: "age",
	albedo: "albedo",
	inertiaFactor: "inertiaFactor",
	tidalResponse: "tidalResponse",
	magneticField: "magneticField",
	internalHeat: "internalHeat",
	coreMass: "coreMass",
	oceanCoverage: "oceanCoverage",
	metallicity: "metallicity",
	variability: "variability",
	coolingAge: "coolingAge",
	blackHoleSpin: "blackHoleSpin",
};

/** The help for a value id or a stored field path, or null. */
export function helpFor(id: string): CatalogEntry | null {
	if (id in VALUE_CATALOG) return VALUE_CATALOG[id as ValueId];
	if (id in FIELD_CATALOG) return FIELD_CATALOG[id]!;
	const v = FIELD_VALUES[id];
	return v ? VALUE_CATALOG[v] : null;
}
