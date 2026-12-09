# Astronomy — Design Spec

Dec 8, 2026 · First version built; stars and planets detailed

## Overview

The Astronomy tab is where a project's solar system is designed. It holds the bodies of a world's sky (a system, its stars, planets, moons and smaller bodies), computes what follows from them (periods, distances, day lengths, light, stability), and gives the timeline its astronomical characteristics: the home world's solar day is the length of a day, and calendars take their years and months from the bodies they name ([Calendars](../format/calendars.md#astronomical-characteristics)).

- **A tab of its own,** between the wiki and the timeline in the menu bar (`#/a`), with editors in the Editors column like every viewport.
- **Everything is a body.** A system is a body too: the barycentre at the root of its tree. Its dominant bodies sit at its centre or orbit it, and small satellites orbit them.
- **Given, not derived.** A body stores what the user gave, never what is computed from it, as bindings store rules rather than results. Change a star's mass and every period around it follows. A body's satellites aren't stored either; they come from the others' `parent`.
- **The user picks per pair.** Of each two equivalent values, the body stores the one the user gave, and the other is derived: semi-major axis or period, eccentricity or orbital angular momentum, rotation period, solar day or spin angular momentum, radius or core mass fraction, surface temperature or greenhouse factor. A star gives at most two of radius, luminosity and temperature, and at most two of [Fe/H], X, Y and Z.
- **Models fill the gaps.** Where a value isn't given, a model may estimate it: a star's radius and luminosity from its mass, its activity from its rotation, a rocky planet's radius from its core. A model's value is shown, marked as one, and never stored; typing a value overrides it.
- **Calendars read bodies through exact cycles.** A calendar's year and month come from the bodies it names, rounded to billionths of a day before the calendar kernel sees them, so calendar arithmetic stays exact and every client derives the same dates (see [Tie to the timeline](#tie-to-the-timeline)).
- **Physics optional.** A fantasy sky may give only periods and no masses. Whatever can't be computed from what is given is simply not shown.
- **Scope.** Two-body Keplerian orbits around a parent (patched conics). No n-body simulation, perturbations, tides over time or relativity.

## Bodies

The entity type `body`, in `bodies/`, from format 0.0.6 ([data model](../format/data-model.md#body)). A body can be the subject of a wiki article, like a place.

| Field | Notes |
| --- | --- |
| `name`, `aliases`, `article` | As every named entity. |
| `kind` | `system`, `star`, `planet`, `moon` or `minor` (asteroids, comets, stations, anything else). |
| `parent` | The body it orbits. Null for a system; required for every other kind. Parents form trees, one per system, with no loops. |
| `mass`, `radius` | Optional. A body without a mass is a small, independent satellite: it doesn't pull on its parent. |
| `luminosity`, `temperature` | Stars. Optional; at most two of `radius`, `luminosity` and `temperature`. |
| `composition`, `age`, `luminosityVariance`, `activityCycle`, `magneticField`, `uvLuminosity`, `xrayLuminosity`, `massLossRate` | Stars, all optional ([Stars](#stars)). |
| `albedo` | Planets and moons, for equilibrium temperature. Optional. |
| `coreMassFraction` | Rocky bodies: the mass fraction of the iron core, **or** a `radius`. |
| `surfaceTemperature` **or** `greenhouse` | The mean surface temperature, or the greenhouse factor T_surface / T_eq. |
| `atmosphere` | A surface `pressure` and `gases`, each a share by volume of a known gas or of a named one with its molar mass. |
| `appearance` | Its colours, clouds and seas, in words. |
| `spin` | Rotation: `period` (sidereal) **or** `solarDay` **or** `angularMomentum`, `retrograde`, `axialTilt`, `tiltDirection`, `primeMeridian` (see [Orientation](#orientation)), `inertiaFactor` (k = I / m r², 0.4 when absent). |
| `orbit` | With a parent: `semiMajorAxis` **or** `period`; `eccentricity` **or** `angularMomentum`, or neither for a circular orbit; `inclination`, `ascendingNode`, `periapsisArgument`; and a position at an epoch, `meanAnomaly` at `epochDay`. Angles in degrees. Without an orbit, a body sits at its parent's centre, as the dominant star of a system does. |

A system has none of the physical fields. Its mass is the total of its bodies; its distance from a parent and its angular momentum are left for a later level (a cluster or galaxy that systems orbit), which the format can add without breaking.

**Quantities.** Each value is an exact decimal with its unit, `{ m, e, unit }`, read back exactly as typed ([specification](../format/specification.md#quantities)). Units: kg, Earth, Jupiter and solar masses; m, km, Earth, Jupiter and solar radii, au; s, hours, Earth days, days of this world, Julian years, millions and billions of years; kg m²/s; W and solar luminosities; K and °C; Pa, kPa, bar and atm; gauss and tesla; kg/s and solar masses a year. Switching an input's unit converts what is typed: as many significant digits as were typed (at least 6), or exactly when the conversion is (1 au is 149 597 870.7 km). Shares (albedo, fractions, gases) are typed as fractions or in percent, and stored as fractions.

**Several systems.** The format allows any number. The tab shows one at a time; a picker appears in its toolbar when there are more than one, and the shown system defaults to the home world's.

## Derived values

Computed on the fly in the engine, in double precision, for display only. G = 6.674 30 × 10⁻¹¹ m³ kg⁻¹ s⁻².

**Masses.** A body's total mass is its own plus everything orbiting it. For a body B orbiting P, μ = G(M + m), where m is B's total mass and M is:

- P's own mass, when P is a body;
- when P is a system, the total mass of the system's bodies at its centre (those without an orbit), so a circumbinary planet around two central stars sees both;
- when P is a system with nothing at its centre, the rest of the system's mass. A body that holds more than 1% of the system's mass then orbits it mutually with its siblings, which isn't computed yet: it is shown with a warning and no period.

| Value | Formula | Needs |
| --- | --- | --- |
| Orbital period | P = 2π √(a³ / μ) | a, masses |
| Semi-major axis | a = ∛(μ P² / 4π²) | P, masses |
| Orbital angular momentum | L = m √(μ a (1 − e²)) | a, e, masses |
| Eccentricity | e = √(1 − L² / m² μ a) | L, a, masses |
| Periapsis, apoapsis | a(1 − e), a(1 + e) | a, e |
| Spin angular momentum | L = k m r² · 2π / T_sid | rotation, mass, radius |
| Rotation period | T_sid = 2π k m r² / L | spin L, mass, radius |
| Solar day | 1 / T = 1 / T_sid − 1 / P (prograde; + for retrograde) | rotation, P |
| Sidereal day from a given solar day | 1 / T_sid = 1 / T + 1 / P (prograde; − for retrograde); T_sid = T without an orbit | solar day, P |
| Synodic period seen from the parent (a moon's month) | 1 / S = \|1 / P − 1 / P_parent\| | both periods |
| Synodic period of two siblings | 1 / S = \|1 / P₁ − 1 / P₂\| | both periods |
| Surface gravity, escape velocity, density | g = Gm / r², v = √(2Gm / r), ρ = 3m / 4πr³ | mass, radius |
| Insolation | S = L / 4πd², also relative to Earth's | luminosity, distance to the light |
| Equilibrium temperature | T = (L(1 − A) / 16πσd²)^¼ | luminosity, albedo, distance |
| Habitable zone | √(L / 1.1) to √(L / 0.53) au, L in solar luminosities | luminosity |
| Hill radius | a(1 − e) ∛(m / 3M) | orbit, masses |
| Roche limit (rigid) | R_P (2ρ_P / ρ_B)^⅓ | radii, masses |

A typed angular momentum up to 10⁻⁵ above what a circular orbit of that size allows is taken as circular, so a rounded value never breaks an orbit.

Radius and luminosity in these formulas are a body's given or modelled ones.

**Light.** A body's light comes from its nearest luminous ancestor, at the distance of the link to it: a moon is lit at its planet's distance from the star. For a system, the light is the total of the luminous bodies at its centre.

### Stars

A star's values are worked out in this order, and each is shown with where it came from (given, from the other values, or model):

- **Radius, luminosity, temperature.** With two given, Stefan–Boltzmann, L = 4π R² σ T⁴, gives the third. With fewer, a main-sequence model of the mass gives the luminosity, then the radius, until two are known:
  - L / L☉ = 0.23 M^2.3 below 0.43 M☉, M⁴ below 2, 1.4 M^3.5 below 55, and 32 000 M above;
  - R / R☉ = M^0.8 below 1 M☉, M^0.57 above.
- **Spectral type.** The class from the effective temperature, with lower bounds O 30 000, B 10 000, A 7 500, F 6 000, G 5 200, K 3 700, M 2 400, L 1 300, T 550 K and Y below. The subtype is 10 (upper − T) / (upper − lower), cut to one decimal: 6 109 K is F9.2. The luminosity class comes from log g in cgs: D from 7 (written as a white dwarf's D and temperature index, 50 400 / T), V from 4, IV from 3.5, III from 2, II from 1, and I below.
- **Colour.** A name per class (O blue, B blue-white, A and F white, G yellow, K orange, M red, L dark red, T magenta, Y dark brown), and the blackbody colour (Tanner Helland's fit) for the swatch and the orrery.
- **Light and life.**
  - Bolometric magnitude: 4.74 − 2.5 log₁₀(L / L☉).
  - Main-sequence lifetime: 10 Gyr × (M / M☉) / (L / L☉).
  - Remaining lifetime: that minus the age. A main-sequence star older than it gets a warning.
  - Habitable zone: as in the table above.
  - Generalized frost line: 4.85 √(L / L☉) au.
- **Composition.** Mass fractions X + Y + Z = 1, and Z / X = 0.0181 × 10^[Fe/H] (the solar ratio, Asplund et al. 2009). Any two of [Fe/H], X, Y and Z fix the rest. With one, helium follows the enrichment law Y = 0.2485 + 1.5 Z; with none, [Fe/H] = 0, which gives X = 0.719, Y = 0.268 and Z = 0.013.
- **Activity**, for stars from 0.08 to 1.36 M☉ with a rotation period:
  - Convective turnover: log₁₀ τ = 2.33 − 1.5 M + 0.31 M², in days (Wright et al. 2018).
  - Rossby number: Ro = P_rot / τ.
  - X-ray luminosity: L_x / L = 10^−3.13 up to Ro = 0.13, and 10^−3.13 (Ro / 0.13)^−2.7 above (Wright et al. 2011).
  - Mean surface field: 2 050 G Ro^−0.11 up to Ro = 0.13, and 199 G Ro^−1.26 above (Reiners et al. 2022).
  - Wind mass-loss rate: Ṁ☉ (R / R☉)² (F_x / F_x☉)^1.34 (Wood et al. 2005). Here Ṁ☉ = 2 × 10⁻¹⁴ M☉ a year, F_x is the X-ray flux at the surface, capped at 800 W/m² where the relation ends, and F_x☉ is the model's own Sun's.
  - UV luminosity: a blackbody's share between 10 and 400 nm, for any star.
- **Given only.** The luminosity variance and the activity cycle are shown as given.

These are fits for worldbuilding, not stellar evolution: a star is placed on the main sequence of its mass and stays there.

### Planets

The same for planets, moons and minor bodies:

- **Radius or core mass fraction.** For a rocky body, R / R⊕ = (1.07 − 0.21 CMF) (M / M⊕)^(1/3.7) (Zeng et al. 2016, with Earth's mean radius, 6 371 km). Given the radius, the core mass fraction is solved back, and isn't shown when no value from 0 to 1 fits, as for a body that isn't rocky.
- **Type** from mass and density:
  - dwarf below 0.03 M⊕;
  - with a density of 3 g/cm³ or more: terrestrial below 2 M⊕, super-Earth below 10, mega-Earth above;
  - with less: icy below 1 M⊕, mini-Neptune below 10;
  - ice giant from 10 M⊕, gas giant from 50, brown dwarf from 13 Jupiter masses.
- **Tropics and polar circles.** The tropics are at the obliquity and the polar circles at 90° minus it. A tilt above 90° counts as 180° minus it.
- **Surface temperature or greenhouse factor.** Either gives the other with the equilibrium temperature: T_surface = G × T_eq.
- **Atmosphere.**
  - Partial pressures: each share times the surface pressure.
  - Mean molar mass M̄.
  - Surface density: ρ = P M̄ / R T.
  - Scale height: H = R T / M̄ g.
  - T is the surface temperature, or the equilibrium temperature when there is none.
- **Moons.** The moons are listed nearest first, as major (round: from 10²⁰ kg or a 200 km radius) or minor.

**Positions and distances.** A body's position on a day comes from Kepler's equation M = E − e sin E, solved by Newton's method, rotated by its orbital angles, and added up through its chain of parents. Days convert to seconds with the timeline's day, the home world's solar day. The distance between any two bodies on a day is the length between their positions. Over a span (one synodic period, or the home world's year), the view samples to give the least and greatest distance.

**Warnings,** shown in the view and on the body's page, never stored:

- parents that form a loop, or a parent that doesn't exist;
- an eccentricity outside 0 to below 1, or an orbital angular momentum more than a circular orbit allows;
- a mutual orbit, which isn't computed yet;
- a satellite beyond half its parent's Hill radius (likely unstable) or inside its Roche limit;
- orbits of siblings that cross;
- a home world whose solar day can't be computed, or depends on the day it sets (given in local days), so the timeline's day stays 24 hours;
- values that fix each other given together (a star's radius, luminosity and temperature; a radius and a core mass fraction; a surface temperature and a greenhouse factor), of which the last is left out;
- a composition that doesn't add up, gases whose shares don't add up to 100 %, a temperature at or below absolute zero, and a main-sequence star older than its lifetime.

## Orientation

- **Pole.** `axialTilt` leans the north pole from the orbit's normal. `tiltDirection` says which way: the true anomaly at which the body is at its northern summer solstice, where the north pole leans most toward what it orbits. The pole is cos(tilt)·n̂ − sin(tilt)·û(tiltDirection), with n̂ the orbit's normal and û(ν) the direction of true anomaly ν in the orbit plane. A body with no placed orbit (a star at its system's centre) uses the system's axes as its orbit plane. Without precession the pole is fixed in space.
- **Equinox.** The equator crosses the orbit plane along û(tiltDirection + 90°): the direction of the light at the northern spring equinox, which is the body's right ascension 0.
- **Rotation.** `primeMeridian` is the prime meridian's angle east of the equinox at the spin epoch, the orbit's `epochDay` (or day 0 without one). It turns once per sidereal period, the other way when `retrograde`. Both fields default to 0.

## Frames

Every position is first computed in its system's frame: the system at the origin, z along the reference plane's normal, a child's offset from its parent added without rotation. The kernel's `frames.ts` places other frames on a day, each an origin and three axes in that frame:

| Frame | Origin | Axes | Spherical coordinates |
|---|---|---|---|
| `system` | the system | the reference plane, z up | — |
| `orbital` | a body | x to periapsis, z along the orbit's normal | — |
| `equatorial` | a body | x to the equinox, z to the north pole; inertial | right ascension, declination |
| `fixed` | a body | x to the prime meridian, z to the north pole; turning | longitude, latitude |
| `topocentric` | a place on a body (latitude, longitude, on its radius) | east, north, up | azimuth from north through east, altitude |

`pointIn` moves a point into a frame (translate, then rotate) and `pointOut` back; `directionIn` only rotates, for directions at infinity such as the light of other stars. A frame that needs a body's rotation can't be placed until its rotation is known.

## Sky and eclipses

- **Sky.** `skyOf` gives a body as seen from a frame's origin: its direction, distance and angular radius (asin(R / d)), its phase angle and lit share ((1 + cos φ) / 2) under its light, and its elongation from the observer's own light. A body's light is the nearest luminous body it orbits, or the brightest at its system's centre. Light-time and aberration are ignored and bodies are spheres.
- **One primitive.** An eclipse is a near disc over a far one seen from a point: `discOverlap` classifies the overlap as partial, annular or total and gives the share of the far disc covered (the area of the lens between the two circles). A solar eclipse is a moon over the light seen from its planet; a lunar eclipse is the planet over the light seen from the moon, which is the moon in the planet's shadow; a transit is an inner planet over the light seen from an outer one.
- **Anywhere on the body.** Seen from a body's centre, contact is widened by the body's angular radius as seen from the near body (parallax), so an eclipse visible from any place on it is found. Its type and coverage are those at the best place, approximated by taking the parallax off the separation and measuring the near body from the nearest point of the surface. From a given place (a topocentric frame) nothing is widened.
- **Search.** `findEclipses` samples each pairing's separation 64 times per synodic period, refines each closest approach by golden-section search, and when it dips below contact, finds first and last contact by bisection. It stops after 400 000 samples or 500 results and says how far it got.

## Tie to the timeline

- **Home world.** One body is the timeline's home: the world whose days the timeline counts. It is the timeline's `home`, set in the System editor.
- **The day.** The home world's mean solar day, in physical time, is the day the timeline counts; without a home world a day lasts 24 hours. Changing the home world, or its day, changes every length in days.
- **Years and months.** A calendar names `body`, a body orbiting a star, whose orbital period is its year, and `satellite`, a body orbiting it, whose synodic period is its month ([Calendars](../format/calendars.md#astronomical-characteristics)). Their reference instants come from the orbits' mean longitudes: the year's when the body's is 0, the month's at mean conjunction. Both are picked in the Calendars editor.
- **Edits move calendars.** A body edit, a new parent, a new or deleted body, or a new home world that changes a calendar's year or month is a calendar edit of every mean calendar that follows them: the engine refuses it with `needsMode` until the user chooses keep labels or keep moments, as for a calendar edit. A body a calendar follows can't be deleted, and a change that leaves a calendar without a year or month is refused. Nothing changes the timeline silently.
- **Days of this world.** Periods are shown in the timeline's days beside physical units, and a period may be typed in them (`localDay`), except the home world's own spin and orbit, whose day it would be.
- **Tropical year.** A calendar's year is usually the mean tropical year, which axial precession makes slightly shorter than the orbital (sidereal) period. Precession isn't modelled yet, so a calendar follows the sidereal period; a world that wants the tropical year gives its orbit that period.

## Display

The Display holds the orrery (or the 3D view) and, under it, the list of bodies. Everything else opens in the right column from the left column's three groups: **editors**, offered only in Edit mode (switching to View mode closes an open one), and **viewers** and **calculators**, offered in both modes.

- **Toolbar.** The system picker (with more than one), step back, play and step forward through days, the step size, the shown day and its date in the timeline's first calendar, Now (the timeline's current cursor) and the scale.
- **Orrery.** A top-down SVG of the centred body's satellites, two levels deep, on the shown day. The centre is the selection when bodies orbit it, else the nearest body it orbits that has satellites; selecting a planet with moons zooms into it, and "↑ Out" goes back up. Distances are drawn to scale or on a log scale, mapped radially from the centre, so only shapes centred on it keep their form: orbit lines are drawn for the centre's own satellites only, and each habitable zone is a ring centred on the body whose light makes it. The selected body is ringed, and a body with warnings has a dashed orbit. The shown day is the view's own: a shared cursor that moves both views waits for a cursor command.
- **List of bodies.** Under the orrery, in View and Edit mode alike: the system's bodies as an indented table, nearest first under each parent: kind, distance, year, eccentricity, day, mass, the home world marked ⌂, and a warning mark. A row selects its body.
- **Editors.**
  - **System:** the system's name and the home world, whose solar day is the timeline's day. With no system, it creates one.
  - **Body:** the selected body's given values, by kind, as fields only; what follows from them is in the Body viewer.
    - A star has physical values, composition, age and activity.
    - A planet, moon or minor body has physical values (radius or core mass fraction, albedo, appearance), then surface and atmosphere (surface temperature or greenhouse factor, pressure and a list of gases).
    - Every body has its orbit and rotation (sidereal period, solar day or angular momentum).
    - Per pair, the user chooses which value to give; switching fills the other from its computed value.
    - The draft is solved with the rest of the system as the user types. An empty field shows, greyed, what it would become, and the Body viewer follows, even once the editor is closed, until the draft is saved or reverted.
    - Save sends one `body.edit` and drops the fields of sections the kind doesn't show. A body can be deleted, or a new one added around it with sensible defaults; a new star gives only its mass, so the model fills the rest.
- **Viewers.**
  - **System:** the system at a glance, read-only: its home world, what is at its centre, its bodies counted by kind, its total mass, and each body with warnings.
  - **Body:** the selected body's sheet, read-only: everything known about it, given or computed, with its warnings. Values are listed by section, in a unit fit for their size with a familiar one beside it ("7.128 26 × 10²⁴ kg (1.193 58 M⊕)"), next to "given", "default", or the formula or model each comes from. While the Body editor holds unsaved changes, the sheet shows the draft solved with the rest of the system, and says so.
- **Calculators.** Each follows the shown day.
  - **Distance:** pick two bodies to see their distance on the shown day, its least and greatest over a span, and their synodic period.
  - **Sky position:** from an observer (the home world first) on the shown day, each other body's right ascension and declination, its altitude and azimuth from a place when a latitude and longitude are given, and its lit share; and any eclipse in progress.
  - **Occultations:** a search from the shown day over 1, 10 or 100 of the observer's years, listing solar and lunar eclipses and transits with their type and coverage; each goes to its peak.
- **Orrery stars** are drawn in their blackbody colour.
- **3D.** A Top-down / 3D switch in the toolbar (kept in the route as `#/a/<body>/3d`). The 3D view, drawn with three.js and loaded only when first chosen, centres on the same body as the orrery and shows every body of the system where it is on the shown day, each oriented by its pole with its equator and prime meridian turning with it. Distances from the centre are mapped like the orrery's (log or to scale) keeping their direction, so every body is where it is seen from the centre; as in the orrery, orbit lines are drawn for the centre's own satellites only, and each habitable zone is a band centred on its light, exact around the centre or to scale. Bodies are drawn at a size on screen by kind, or at their true size; a click selects a body, dragging turns the camera and the wheel zooms.
- **Wiki.** A body's page has a structured panel: kind, what it orbits, what orbits it, year, distance, eccentricity, day, month and surface gravity; for a star its type, colour, temperature and luminosity; for a planet its type, surface temperature, pressure and moons.

## Engine

- **Kernel.** `kernels/orbits` is pure: units and decimals, Kepler orbits, the derived formulas, the star and planet models (`stars.ts`, `planets.ts`), and `solve`, which takes the stored bodies and the day length and gives every derived value and warning. `model/bodies.ts` solves once with 24-hour days to find the home world's solar day, then again with it. `model/cycles.ts` turns a calendar's bodies into its exact cycles, from `meanLongitudeZero` and `meanConjunction` in `derived.ts`. The UI reads its unit table and decimal parsing through `@lorebat/engine/orbits`, and runs `solve` there on the Body editor's draft for its preview.
- **Commands.** `body.create`, `body.edit` (the whole given state, one undo step), `body.setParent` (refuses loops, a system under a body, and a body without a parent), `body.delete` (refuses a body a calendar follows, asks `deleteSubtree` when bodies orbit it, clears the home world if it deletes it, and keeps articles as generic articles), and `timeline.setHome`. Each takes an optional `mode`, needed when it moves mean calendars.
- **Frames, sky and eclipses.** `kernels/orbits` also holds `orientation.ts` (each body's equatorial axes, solved once, and its rotation), `frames.ts`, `sky.ts` and `eclipses.ts`, pure like the rest.
- **Queries.** `astronomy.info` (every body with its given and derived values and warnings, the home world and the day length), `astronomy.positions` (a system on a day, with 3D orbit paths and each body's equatorial axes and rotation), `astronomy.distance`, `astronomy.sky` (the system seen from a body's centre or a place on it, with eclipses in progress) and `astronomy.eclipses` (a search between two days, at most 200 000 days).

## Open questions

- **Mutual orbits.** Binary stars orbiting their barycentre, with planets around one of them (S-type) or both (P-type, which works already when the stars are at the centre).
- **A shared cursor.** A `timeline.setCursor` command, so moving the day in either view moves the other.
- **Generated events.** Eclipses (found by `findEclipses`), conjunctions and equinoxes as recurrences or materialized events in the timeline.
- **Star map.** Background stars as directions in the system's frame, seen through `directionIn` from any equatorial or topocentric frame, with magnitudes for the planets beside them.
- **Seen from a place.** The 3D view from a body's surface, and eclipse searches from one place rather than anywhere on the body.
- **Fixed skies.** A flag for bodies that keep a period with no physics behind it, so derived checks leave them alone.
- **Evolving stars.** Luminosity and radius that change with age, and giants after the main sequence.
- **A greenhouse model.** A factor from the atmosphere's gases and pressure, rather than given.
- **Precession.** A precession period, so a calendar can follow the tropical year rather than the sidereal one.
- **Equinox and new moon.** The year's instant is where the mean longitude is 0, measured in the orbit's own plane, and the month's a mean conjunction, ignoring the moon's inclination. An equinox from the axial tilt's direction, and true rather than mean instants, would need a calendar that follows uneven cycles.
