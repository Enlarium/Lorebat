# Astronomy module spec

Dec 9, 2026 · @Xav

## Overview and conventions

The astronomy module models one central body with a tree of satellites, each of which can have sub-satellites. Bodies fall into six classes based on what supports them and where their energy comes from, not on what they are made of. Composition (rocky, icy, metallic, ocean) is a derived label, not a class.

### Provenance levels

| Level | Code | Meaning |
| --- | --- | --- |
| Defined | D | Entered by the user. Has a sensible default from a template (Sun, Earth, Jupiter, Moon). |
| Derived | Δ | Computed from other values. Read-only. |
| Derived, overridable | Δ\* | Computed by default. The user can pin a value; the UI flags pinned values that differ from the computed value by more than about 25%. |
| Optional | O | May be left empty. Calculations that need it fall back to a default or are skipped. |

Fields inside a solving group can switch between defined and derived depending on which ones the user pins; see Solving model.

### Storage units

| Quantity | Unit |
| --- | --- |
| Mass | kg |
| Distance, radius | m |
| Density | kg/m³ |
| Pressure | Pa |
| Temperature | K |
| Time | s |
| Velocity | m/s |
| Angle | degrees |
| Luminosity | W |
| Power per area (flux) | W/m² |
| Gas amounts | mole fraction (0–1) |

The UI shows convenient units: Earth, Jupiter and solar masses and radii; AU; hours, days and years; g/cm³; bar or atm; °C.

### Conventions

- **Rotation direction.** Axial tilt runs 0–180° (IAU style). Tilt above 90° means retrograde rotation; Venus is 177°. Rotation period is always positive.
- **Apsides.** Stored as periapsis and apoapsis. Display names follow the parent: perihelion/aphelion (the Sun), periastron/apastron (other stars), perigee/apogee (Earth), perijove/apojove (Jupiter), otherwise periapsis/apoapsis.
- **Reference planes.** Moons measure inclination from the parent's equator. Planets measure it from a system reference plane, by default the central body's equator.
- **Age.** Stored once on the system and inherited by every body.
- **Formulas.** Formulas marked "Earth units" or "solar units" take inputs divided by the Earth or solar value and return results in the same units. All other formulas use SI.

## Body classes

There are six classes, each with mechanics no other class shares.

| Class | Supported by | Subtypes | Mechanics unique to this class |
| --- | --- | --- | --- |
| Star | Thermal pressure from fusion | Main sequence; giant stages are a derived life stage | Mass sets luminosity, radius, temperature and lifetime. Defines the habitable zone and frost line for its descendants. |
| Stellar remnant | Degeneracy pressure, or none | White dwarf, neutron star, black hole | No fusion; light comes from cooling or accretion. Radius shrinks as mass grows. A black hole has no surface. |
| Giant | Gas pressure; no solid surface | Gas giant, ice giant, brown dwarf | "Surface" is the 1-bar level. Radius stays near 1 Jupiter radius across most masses. Internal heat, large moon systems, rings. |
| Terrestrial | Rock, ice or metal heavy enough to be round | Composition label: iron, rocky, icy, ocean | Solid surface, so surface pressure, climate and habitability apply. |
| Minor body | Material strength; not round | Asteroid, comet, small moon | Irregular three-axis shape, very weak gravity, no atmosphere (comets grow a coma when warm). |
| Belt / ring | A population, not a single body | Asteroid belt, debris belt, planetary ring | Inner and outer radius plus total mass instead of a radius. |

Artificial bodies (stations, megastructures) use whichever class matches their physics. Setting Formation Origin to *artificial* switches off plausibility warnings.

### Components

A body is built from components rather than inheriting from one class tree. The class decides which components a body can have.

| Component | Star | Remnant | Giant | Terrestrial | Minor body | Belt / ring |
| --- | --- | --- | --- | --- | --- | --- |
| Core (mass, radius, rotation) | Yes | Yes | Yes | Yes | Yes | No |
| Orbit | If not central | If not central | If not central | If not central | If not central | Yes |
| Luminous | Yes | Yes | Brown dwarf only | No | No | No |
| Surface | No | No | No | Yes | Yes | No |
| Atmosphere | No | No | Yes (no surface) | Optional | No (coma only) | No |
| Climate | No | No | Partial (1-bar temperature) | Yes | No | No |
| Rings | No | No | Optional | Optional | Optional | No |

Any class can be the central body. A star is typical; a giant or black hole works for moon-only or exotic settings.

## Solving model

Fields are organized into solving groups. Each group needs a fixed number of user inputs. The editor picks a solver based on which fields the user has pinned, and computes the rest of the group.

### Field states

| State | Set by | Appearance | Editable | Saved |
| --- | --- | --- | --- | --- |
| Pinned | User | Normal text, pin icon filled | Yes | Value and the unit it was typed in |
| Derived | Solver | Grey text, pin icon outlined | Yes, by pinning (see Editing rules) | No; recomputed on load |
| Default | Template, or a released pin | Italic placeholder | Yes | Yes, marked as default |

The saved pins are the source of truth. Canonical SI values are a cache, recomputed whenever anything upstream changes. A new body starts with every group filled with defaults, so all derived values exist from the start.

### Groups

| Group | Fields | Inputs needed | Takes from other groups |
| --- | --- | --- | --- |
| Star | M, L, R, T\_eff, spectral type | 1 on the main sequence; 3 on the giant branch (M plus two of L, R, T\_eff) | System age |
| Bulk (terrestrial) | M, R, ρ, g, v\_esc, CMF, W | 2; 3 when W > 0 | Nothing |
| Bulk (giant, minor body) | M, R, ρ, g, v\_esc | 1 for giants (radius from the fit) or 2 if radius is pinned; 2 for minor bodies | Age (giants) |
| Orbit shape | a, T\_orb, e, r\_peri, r\_apo | 2 | Parent mass, own mass |
| Spin | P\_rot, T\_sol, rotation mode | 1; 0 when locked or resonant | Orbit shape of the body's star-orbiting ancestor, axial tilt |
| Greenhouse | τ, T\_s, ΔT, T\_s/T\_eq | 1 | T\_eq |

### Valid pin sets

- **Star.** On the main sequence, any one of M, L, R, T\_eff or spectral type. The mass fits are monotonic, so each inverts uniquely. On the giant branch, M plus any two of L, R and T\_eff.
- **Bulk.** Any two of M, R, ρ, g, v\_esc and CMF. When W > 0, add a third pin, which must be CMF or W.
- **Orbit shape.** Any two of a, T\_orb, e, r\_peri and r\_apo, except a with T\_orb (they carry the same information).
- **Spin.** P\_rot or T\_sol. Choosing locked or resonant rotation mode removes this group's input.
- **Greenhouse.** Any one of τ, T\_s, ΔT or T\_s/T\_eq.

Each relation is written once as an equation. Common pin sets get closed-form solvers (see the formulas in each body section). Any other valid pin set falls back to a numeric root-finder such as Brent's method, bracketed by the field's allowed range. The list of valid pin sets is computed ahead of time, so the UI knows which fields to offer.

### Solving order

Groups are evaluated as a dependency graph. Within a body: star or bulk, then orbit shape, then spin, then atmosphere and greenhouse. Across the tree, parents solve before children.

- Pins decide what holds still when something upstream changes. A planet with a pinned 365-day year keeps that year when its star's mass changes; its semi-major axis moves instead.
- When an upstream edit changes other bodies' derived values, show a short notice, such as "Changing star mass moved 4 orbits."
- No pin choice may create a cycle between groups. New groups must be checked for this.

### Editing rules

1. Typing into a derived field, or clicking its pin icon, pins it. If the group already has all its inputs, the least recently edited pin in that group is released. Hovering the pin icon names the field that would be released.
2. Deleting a pinned value releases it to the Default state, keeping its current value so nothing jumps. That frees the group for another pin.
3. Rotation mode is a pin on a choice field. Switching it to locked or resonant releases the spin pin.
4. Values keep the unit the user typed: 24 h stays 24 h, not 23.9999 h after a round trip through seconds.
5. Inputs with no physical solution show an error on the field, and nothing is clamped silently. Examples:
   - T\_s below T\_eq (would need negative τ)
   - r\_peri above r\_apo
   - a solar day equal to the orbital period (use locked rotation mode instead)
   - a derived CMF above 1

### Not adopted as inputs

- **Angular momentum.** Few worldbuilders know these values, so they are shown as derived values only (see Orbiting bodies). Periapsis and apoapsis cover the need for an alternative to eccentricity.
- **Stellar activity outputs** (Rossby number, X-ray and UV luminosity, magnetic field, wind mass loss) are outputs of an activity model, listed under Future extensions.
- **Bolometric magnitude and X/Y/Z composition** are display units for luminosity and metallicity, not separate solving modes (see Stars).

## All bodies

Every body except a belt or ring has these characteristics. G = 6.674×10⁻¹¹ m³ kg⁻¹ s⁻².

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Name | D | Text |
| Class | D | Star, stellar remnant, giant, terrestrial, minor body, belt / ring |
| Mass (M) | D | Positive |
| Radius (R) | Δ\* or D | Derived from mass for stars, remnants and giants. Defined for terrestrials and minor bodies (see those sections). |
| Rotation period | D | Sidereal rotation period, positive. Derived when the rotation mode is locked or resonant (see Orbiting bodies). |
| Density (ρ) | Δ | Mean density |
| Surface gravity (g) | Δ | At the surface, or the 1-bar level for giants |
| Escape velocity | Δ | From the surface |
| Gravity at elevation | Δ (calculator) | Takes elevation h above the radius |
| Rotational velocity at equator | Δ | Useful for flattening and launch sites |
| Formation origin | O | Native, captured, impact-formed, accreted, artificial |
| Composition notes | O | Free text |

**Density**

```latex
\rho = \frac{3M}{4\pi R^3}
```

**Surface gravity**

```latex
g = \frac{GM}{R^2}
```

**Escape velocity**

```latex
v_{esc} = \sqrt{\frac{2GM}{R}}
```

**Gravity at elevation h**

```latex
g(h) = \frac{GM}{(R+h)^2}
```

**Equatorial rotational velocity**, with P\_rot the rotation period

```latex
v_{eq} = \frac{2\pi R}{P_{rot}}
```

**Alternative bulk inputs.** Any two of M, R, ρ, g and v\_esc fix the body. Solve for R first, then M = gR²/G (or M = ρ · 4πR³/3 when g isn't known).

| Pinned pair | Radius |
| --- | --- |
| M, ρ | R = (3M / 4πρ)^⅓ |
| M, g | R = √(GM / g) |
| M, v\_esc | R = 2GM / v\_esc² |
| ρ, g | R = 3g / (4πGρ) |
| g, v\_esc | R = v\_esc² / (2g) |
| ρ, v\_esc | R = v\_esc · √(3 / 8πGρ) |

## Orbiting bodies

Every body except the central one has an orbit. M is the parent's mass, m the body's own mass.

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Parent body | D | Any body except a belt or ring |
| Semi-major axis (a) | D or Δ (orbit shape group) |  |
| Eccentricity (e) | D or Δ (orbit shape group) | 0 ≤ e < 1 |
| Inclination (i) | D | Degrees, from the reference plane (see Conventions) |
| Axial tilt (ε) | D | 0–180° |
| Rotation mode | D | Free, tidally locked, or resonant (p:q, e.g. 3:2) |
| Argument of periapsis (ω) | O | Needed only to place bodies at a date |
| Longitude of ascending node (Ω) | O | Needed only to place bodies at a date |
| Mean anomaly at epoch (M₀) | O | Needed only to place bodies at a date |
| Orbital period | Δ |  |
| Periapsis, apoapsis | Δ | Display name follows the parent |
| Rotation period | Δ when locked or resonant | Otherwise defined on the body |
| Solar day | Δ | Measured against the nearest luminous ancestor |
| Tropics | Δ | Latitude |
| Polar circles | Δ | Latitude |
| Hill radius | Δ | Region where this body, not its parent, controls satellites |
| Roche limit | Δ | Per satellite, using this body as the primary |
| Barycenter offset | Δ | Distance from the parent's center |
| Synchronous orbit radius | Δ | Satellites inside it spiral inward |
| Stellar flux | Δ | Starlight received |
| Equilibrium temperature | Δ | Temperature with no atmosphere or internal heat |

**Orbital period**

```latex
T_{orb} = 2\pi\sqrt{\frac{a^3}{G(M+m)}}
```

**Periapsis and apoapsis**

```latex
r_{peri} = a(1-e) \qquad r_{apo} = a(1+e)
```

**Alternative orbit inputs.** Any two of a, T\_orb, e, r\_peri and r\_apo fix the orbit, except a with T\_orb. If T\_orb is pinned, get a from it first:

```latex
a = \left(\frac{G(M+m)\,T_{orb}^2}{4\pi^2}\right)^{1/3}
```

Then:

| Pinned pair | Solve |
| --- | --- |
| r\_peri, r\_apo | a = (r\_peri + r\_apo)/2, e = (r\_apo − r\_peri)/(r\_apo + r\_peri) |
| a, r\_peri | e = 1 − r\_peri/a |
| a, r\_apo | e = r\_apo/a − 1 |
| e, r\_peri | a = r\_peri/(1 − e) |
| e, r\_apo | a = r\_apo/(1 + e) |

**Rotation period when locked or resonant.** Locked is the case p:q = 1:1. Mercury's 3:2 means three rotations per two orbits.

```latex
P_{rot} = \frac{q}{p}\,T_{orb}
```

**Solar day.** Use the minus sign when rotation is prograde (tilt below 90°) and the plus sign when it is retrograde. A tidally locked body has an infinite solar day relative to its parent; for moons, T\_orb here is the orbit of the ancestor that circles the star (a moon's solar day is approximately its rotation measured against the planet's year).

```latex
\frac{1}{T_{sol}} = \left|\frac{1}{P_{rot}} \mp \frac{1}{T_{orb}}\right|
```

**Rotation period from a pinned solar day.** T\_orb is the star-orbiting ancestor's orbital period (the year). A prograde solar day has two possible rotation periods. Use the fast one by default. The slow one exists only when T\_sol > T\_orb; offer it then as a "spins slower than it orbits" toggle.

```latex
\text{prograde, fast: } \frac{1}{P_{rot}} = \frac{1}{T_{sol}} + \frac{1}{T_{orb}} \qquad \text{prograde, slow: } \frac{1}{P_{rot}} = \frac{1}{T_{orb}} - \frac{1}{T_{sol}} \qquad \text{retrograde: } \frac{1}{P_{rot}} = \frac{1}{T_{sol}} - \frac{1}{T_{orb}}
```

Retrograde rotation needs T\_sol < T\_orb. For a moon, T\_orb in this formula is its planet's year; the moon's own orbital period is its month.

**Tropics and polar circles.** For tilt above 90°, use 180° − ε in its place.

```latex
\phi_{tropic} = \varepsilon \qquad \phi_{polar} = 90^\circ - \varepsilon
```

**Hill radius**

```latex
r_H \approx a(1-e)\sqrt[3]{\frac{m}{3M}}
```

**Roche limit** for a satellite of density ρ\_s around this body (radius R, density ρ). Use 2.44 for fluid or rubble-pile satellites and 1.26 for rigid ones.

```latex
d_{Roche} \approx 2.44\,R\left(\frac{\rho}{\rho_s}\right)^{1/3}
```

**Barycenter offset** from the parent's center

```latex
d_{bary} = a\,\frac{m}{M+m}
```

**Synchronous orbit radius** around this body

```latex
r_{sync} = \sqrt[3]{\frac{G m P_{rot}^2}{4\pi^2}}
```

**Stellar flux**, time-averaged over an eccentric orbit, with L the star's luminosity and a the distance to the star (for a moon, use its planet's orbit)

```latex
S = \frac{L}{4\pi a^2\sqrt{1-e^2}}
```

**Equilibrium temperature.** A is the Bond albedo and σ = 5.670×10⁻⁸ W m⁻² K⁻⁴. f = 4 when heat spreads around the whole body (fast rotators or thick atmospheres); f = 2 for the day side of a tidally locked body with no atmosphere.

```latex
T_{eq} = \left(\frac{S(1-A)}{f\sigma}\right)^{1/4}
```

**Angular momentum** (derived display only). k is the body's moment of inertia factor.

```latex
L_{orb} = \frac{mM}{M+m}\sqrt{G(M+m)\,a\,(1-e^2)} \qquad L_{spin} = k\,m R^2\,\frac{2\pi}{P_{rot}}
```

## Stars

A star's mass and age determine almost everything else. Formulas below use solar units: M in solar masses (1.989×10³⁰ kg), L in solar luminosities (3.828×10²⁶ W), R in solar radii (6.957×10⁸ m).

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D | 0.08–150 solar masses |
| Age | D (from system) |  |
| Metallicity \[Fe/H\] | O | Default 0 (solar). Informational; not used in the fits below. |
| Luminosity | Δ\* | Main-sequence fit |
| Radius | Δ\* | Main-sequence fit |
| Effective temperature | Δ |  |
| Spectral type | Δ | Letter and subclass, plus luminosity class from life stage |
| Color | Δ | sRGB from blackbody temperature |
| Main-sequence lifetime | Δ |  |
| Life stage | Δ | Main sequence, giant branch, or ended |
| Habitable zone | Δ | Inner and outer edge |
| Frost line | Δ |  |
| Luminosity variability | O | Default from spectral type |
| Activity cycle | O | Period and amplitude; default from spectral type |
| Axial tilt | O | Only matters for display |

Stars do not use core mass fraction, albedo or surface characteristics.

**Display units.** Luminosity can also be shown and entered as absolute bolometric magnitude, and metallicity as mass fractions X, Y and Z. These are unit conversions, not separate solving modes. Z uses the solar value 0.0134; the helium relation is a rough enrichment law.

```latex
M_{bol} = 4.74 - 2.5\log_{10}L \qquad Z \approx 0.0134\times10^{[Fe/H]} \qquad Y \approx 0.248 + 1.5Z \qquad X = 1 - Y - Z
```

**Luminosity** (main-sequence mass–luminosity fit, solar units)

```latex
L \approx \begin{cases} 0.23\,M^{2.3} & M < 0.43 \\ M^{4} & 0.43 \le M < 2 \\ 1.4\,M^{3.5} & 2 \le M < 55 \\ 32000\,M & M \ge 55 \end{cases}
```

**Radius** (main-sequence fit, solar units)

```latex
R \approx \begin{cases} M^{0.8} & M < 1 \\ M^{0.57} & M \ge 1 \end{cases}
```

**Mass from an alternative star input** (main sequence, solar units). Each fit is monotonic, so it inverts. The piecewise fits leave small gaps at the boundaries; pick the branch whose mass range contains the result, or solve numerically.

```latex
M \approx \begin{cases} (L/0.23)^{1/2.3} & L < 0.033 \\ L^{1/4} & 0.033 \le L < 16 \\ (L/1.4)^{1/3.5} & 16 \le L < 1.7\times10^{6} \\ L/32000 & L \ge 1.7\times10^{6} \end{cases} \qquad M \approx \begin{cases} R^{1/0.8} & R < 1 \\ R^{1/0.57} & R \ge 1 \end{cases}
```

From T\_eff, solve T\_eff(M) numerically using the luminosity, radius and temperature formulas. From a spectral type with subclass s (0–9), take the temperature inside the letter's band, then solve as for T\_eff. O stars use 30,000–50,000 K as their band.

```latex
T_{eff} = T_{hot} - \frac{s}{10}\left(T_{hot} - T_{cool}\right)
```

**Effective temperature** (SI), from the Stefan–Boltzmann law

```latex
T_{eff} = \left(\frac{L}{4\pi R^2 \sigma}\right)^{1/4}
```

In solar units, with the Sun at 5772 K:

```latex
T_{eff} \approx 5772\,\mathrm{K} \times L^{1/4} R^{-1/2}
```

**Spectral type.** Pick the letter by temperature, then the subclass, 0 to 9.9 in steps of 0.1, by linear position inside its band (0 at the hot end). Luminosity class is V on the main sequence and III on the giant branch.

| Letter | Temperature (K) |
| --- | --- |
| O | above 30,000 |
| B | 10,000–30,000 |
| A | 7,500–10,000 |
| F | 6,000–7,500 |
| G | 5,200–6,000 |
| K | 3,700–5,200 |
| M | 2,400–3,700 |

**Color.** Integrate Planck's law against the CIE 1931 color-matching functions to get XYZ, convert to linear sRGB, normalize so the largest channel is 1, then gamma-encode. A lookup table every 100 K is accurate enough and cheaper.

```latex
B_\lambda(T) = \frac{2hc^2}{\lambda^5}\,\frac{1}{e^{hc/\lambda k T}-1}
```

**Main-sequence lifetime** (Sun = 10 Gyr)

```latex
t_{MS} \approx 10\,\mathrm{Gyr} \times \frac{M}{L}
```

**Life stage.** Age below t\_MS is main sequence. Age between t\_MS and about 1.15 t\_MS is the giant branch, where the derived radius and luminosity no longer apply and the user should pin them. Beyond that the star has ended. The editor should offer conversion to a remnant: a white dwarf below about 8 solar masses, a neutron star from about 8 to 20, and a black hole above about 20.

**Brightening over time.** Main-sequence stars brighten as they age. The Sun's luminosity was about 70% of today's when it formed (Gough 1981). With t\_☉ = 4.6 Gyr this becomes:

```latex
L(t) = \frac{L_{now}}{1 + \tfrac{2}{5}\left(1 - t/t_{now}\right)}
```

Applying it to other stars by scaling t\_now to the star's age is an approximation; keep luminosity overridable.

**Habitable zone.** Kopparapu et al. (2014) give the effective flux at each edge as a polynomial in temperature, valid for 2,600–7,200 K. T⋆ = T\_eff − 5780 K.

```latex
S_{eff} = S_{eff\odot} + aT_\star + bT_\star^2 + cT_\star^3 + dT_\star^4 \qquad d_{HZ} = \sqrt{\frac{L}{S_{eff}}}\ \mathrm{AU}
```

| Coefficient | Inner edge (runaway greenhouse) | Outer edge (maximum greenhouse) |
| --- | --- | --- |
| S\_eff☉ | 1.107 | 0.356 |
| a | 1.332×10⁻⁴ | 6.171×10⁻⁵ |
| b | 1.580×10⁻⁸ | 1.698×10⁻⁹ |
| c | −8.308×10⁻¹² | −3.198×10⁻¹² |
| d | −1.931×10⁻¹⁵ | −5.575×10⁻¹⁶ |

Outside 2,600–7,200 K, fall back to the simple version:

```latex
d_{inner} \approx \sqrt{L/1.1}\ \mathrm{AU} \qquad d_{outer} \approx \sqrt{L/0.53}\ \mathrm{AU}
```

**Frost line.** The water-ice line during planet formation, using Hayashi's 2.7 AU for the Sun. It marks where giants and icy bodies formed, not a boundary that exists today.

```latex
d_{frost} \approx 2.7\,\mathrm{AU} \times \sqrt{L}
```

**Default variability by spectral type**

| Type | Default behavior |
| --- | --- |
| O, B | Strong winds; slow pulsations possible |
| A, F | Low activity; some pulsate |
| G, K | Activity cycle of about 7–15 years; luminosity varies about 0.1% |
| M | Frequent flares; young M dwarfs flare strongly for over 1 Gyr |

## Stellar remnants

Remnants have no fusion, so brightness comes from cooling (white dwarfs) or accretion (black holes, optionally neutron stars). c = 2.998×10⁸ m/s.

### White dwarf

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D | 0.17–1.44 solar masses; typical 0.6 |
| Cooling age | D | Time since the star ended; defaults to system age minus progenitor lifetime |
| Radius | Δ\* | About Earth-sized; smaller when heavier |
| Luminosity | Δ\* | From cooling |
| Effective temperature, color, spectral type | Δ | Same formulas as stars; type letter is D |
| Habitable zone, flux | Δ | Same formulas as stars; the zone moves inward as it cools |

**Radius** (Nauenberg 1972), with M\_Ch = 1.44 solar masses

```latex
R \approx 0.0126\,R_\odot\left[\left(\frac{M}{M_{Ch}}\right)^{-2/3} - \left(\frac{M}{M_{Ch}}\right)^{2/3}\right]^{1/2}
```

**Luminosity** (Mestel cooling, carbon–oxygen core, solar units, t in years)

```latex
L \approx \left(\frac{8.8\times10^{6}\,M^{5/7}}{t_{cool}}\right)^{7/5}
```

### Neutron star

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D | About 1.1–2.3 solar masses |
| Radius | Δ\* | Default 12 km; real range about 10–13 km |
| Rotation period | D | Milliseconds to seconds |
| Magnetic field | O | Tesla; typical 10⁸, magnetars 10¹¹ |
| Pulsar | O | Trait; beams sweep the system each rotation |
| Luminosity | O | Thermal emission is negligible for heating planets; use for accretion or pulsar wind |

### Black hole

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D | Above about 3 solar masses for stellar black holes |
| Spin (a\*) | O | 0 to just under 1 |
| Event horizon radius | Δ | Replaces radius; no surface, density or surface gravity |
| Photon sphere, innermost stable orbit | Δ | Satellites must orbit outside the innermost stable orbit |
| Accretion disk | O | Accretion rate and efficiency; provides luminosity |

**Event horizon.** With no spin this is the Schwarzschild radius r\_s.

```latex
r_s = \frac{2GM}{c^2} \qquad r_+ = \frac{GM}{c^2}\left(1 + \sqrt{1 - a_*^2}\right)
```

**Photon sphere and innermost stable circular orbit** (no spin; spin moves the prograde orbit inward to as little as r\_s/2)

```latex
r_{ph} = 1.5\,r_s \qquad r_{ISCO} = 3\,r_s
```

**Accretion luminosity**, with Ṁ the accretion rate in kg/s and efficiency η about 0.06 (no spin) to 0.42 (maximum spin)

```latex
L_{acc} = \eta\,\dot{M}c^2
```

## Giants

Giants have no solid surface. Radius, gravity, escape velocity and temperature are all measured at the 1-bar pressure level.

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D |  |
| Subtype | D | Gas giant (about 0.1–13 Jupiter masses), ice giant (about 10–50 Earth masses), brown dwarf (13–80 Jupiter masses) |
| Rotation period | D |  |
| Radius | Δ\* | Mass–radius fit; inflated if close to the star |
| Moment of inertia factor (k) | Δ\* | Default 0.25 gas giant, 0.23 ice giant |
| Internal heat | Δ\* | From mass and age; defined for ice giants |
| Effective temperature | Δ | Starlight plus internal heat |
| Flattening | Δ | From rotation |
| Atmospheric composition | O | Default H₂ 86%, He 13.6%, trace CH₄, NH₃, H₂O |
| Bands, storms | O | Descriptive |
| Magnetic field | O |  |
| Core mass | O | Poorly known even for Jupiter; never derived |
| Rings | O | See Belts and rings |

Giants have no surface pressure, surface temperature or habitability; those apply to their moons. Brown dwarfs also get the Luminous component, using the internal-heat formula below for luminosity.

**Radius.** Power laws with exponents from Chen & Kipping (2017), anchored to Neptune (17.1 Earth masses, 3.88 Earth radii) and Jupiter (317.8 Earth masses, 11.21 Earth radii). Where the two curves meet, take the smaller value.

```latex
R \approx \begin{cases} 3.88\,R_\oplus\left(\dfrac{M}{17.1\,M_\oplus}\right)^{0.59} & \text{ice giants and light gas giants} \\[2ex] 1.0\,R_J\left(\dfrac{M}{M_J}\right)^{-0.04} & M \gtrsim 0.4\,M_J \end{cases}
```

Giants with an equilibrium temperature above about 1,000 K (hot Jupiters) can be inflated to as much as 2 Jupiter radii; let the user pin the radius. Young giants and brown dwarfs are larger and shrink as they cool.

**Internal heat** for gas giants and brown dwarfs (Burrows & Liebert 1993 scaling, anchored to Jupiter's internal output of about 3.3×10¹⁷ W at 4.6 Gyr). Rough; keep it overridable. Ice giants vary too much (Uranus emits almost nothing, Neptune a lot), so their internal heat is defined.

```latex
L_{int} \approx 3.3\times10^{17}\,\mathrm{W}\left(\frac{t}{4.6\,\mathrm{Gyr}}\right)^{-1.3}\left(\frac{M}{M_J}\right)^{2.64}
```

**Effective temperature**, combining starlight (T\_eq from Orbiting bodies) with internal heat

```latex
T_{int} = \left(\frac{L_{int}}{4\pi R^2\sigma}\right)^{1/4} \qquad T_{eff} = \left(T_{eq}^4 + T_{int}^4\right)^{1/4}
```

**Flattening** (Darwin–Radau), with ω = 2π/P\_rot. It reproduces Jupiter (0.065) and Earth (0.0034) closely, and applies to any round body.

```latex
q = \frac{\omega^2 R^3}{GM} \qquad f \approx \frac{\tfrac{5}{2}q}{1 + \tfrac{25}{4}\left(1 - \tfrac{3}{2}k\right)^2}
```

Equatorial and polar radius follow from the mean radius: R\_eq ≈ R(1 + f/3), R\_pol ≈ R(1 − 2f/3).

## Terrestrial bodies

Terrestrial bodies are round and have a solid surface, which brings surface pressure, climate and habitability. Rocky, icy, iron and ocean are derived composition labels, not separate classes.

### Structure

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D |  |
| Radius | D or Δ | Define radius and derive composition, or define composition and derive radius |
| Core mass fraction (CMF) | Δ or D | Iron share of the rock-and-iron part; Earth 0.32 |
| Water mass fraction (W) | D | Ice and liquid water share of total mass; default 0 |
| Composition label | Δ | Iron (CMF > 0.6), rocky, ocean (W > 0 with liquid surface water), icy (W > 0.1 and surface frozen) |
| Moment of inertia factor (k) | Δ\* | 0.4 − 0.24·CMF as a rough default (Earth 0.33) |
| Albedo (A) | D | Bond albedo; Earth 0.30 |

**Radius from composition, dry worlds** (Fortney et al. 2007, valid 0.01–1,000 Earth masses). Earth units, x = log₁₀ M, rock mass fraction rmf = 1 − CMF. Reproduces Earth, Mars and the Moon within about 5%.

```latex
R = \mathrm{rmf}\,(0.0592x^2 + 0.2337x + 0.3102) + (0.0975x^2 + 0.4938x + 0.7932)
```

**CMF from radius.** The formula is linear in rmf, so it inverts directly:

```latex
\mathrm{CMF} = 1 - \frac{R - (0.0975x^2 + 0.4938x + 0.7932)}{0.0592x^2 + 0.2337x + 0.3102}
```

A CMF above 1 means the body is denser than pure iron: flag it as impossible. A CMF below 0 means it needs water or ice: solve for W with the formula below and suggest the icy or ocean label.

**Radius from composition, water-rich worlds** (Fortney et al. 2007, ice–rock mixture; treats the non-water part as silicate). Earth units, x = log₁₀ M.

```latex
R = (0.0912W + 0.1603)x^2 + (0.3330W + 0.7387)x + (0.4639W + 1.1193)
```

This is also linear in W, so W can be solved from a defined radius the same way. Mass and radius alone cannot separate iron, rock and water; when W > 0 the user must define one of CMF or W.

**Mass from radius and composition.** Both Fortney formulas are quadratic in x = log₁₀ M, so a pinned radius with a pinned CMF (or W) solves directly. Take the larger root; the smaller one is unphysical.

```latex
\alpha x^2 + \beta x + \gamma = 0 \qquad x = \frac{-\beta + \sqrt{\beta^2 - 4\alpha\gamma}}{2\alpha} \qquad M = 10^{x}
```

| Coefficient | Dry (rmf = 1 − CMF) | Water-rich |
| --- | --- | --- |
| α | 0.0592·rmf + 0.0975 | 0.0912·W + 0.1603 |
| β | 0.2337·rmf + 0.4938 | 0.3330·W + 0.7387 |
| γ | 0.3102·rmf + 0.7932 − R | 0.4639·W + 1.1193 − R |

CMF paired with ρ, g or v\_esc has no closed form; use the numeric fallback.

### Atmosphere

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Surface pressure (P) | D | 0 for airless bodies; Earth 101,325 Pa |
| Composition | D | Mole fractions summing to 1 |
| Partial pressures | Δ |  |
| Mean molar mass (μ) | Δ |  |
| Surface air density | Δ |  |
| Scale height | Δ |  |
| Exobase temperature | Δ\* | Default 2 × surface temperature; rough |
| Gas retention per gas | Δ | Retained or escaping |

Composition entries, with molar masses in g/mol: N₂ 28.01, O₂ 32.00, Ar 39.95, CO₂ 44.01, H₂O 18.02, CH₄ 16.04, H₂ 2.016, He 4.003, Ne 20.18, SO₂ 64.07, NH₃ 17.03, plus *other* with a user-set molar mass.

**Partial pressure and mean molar mass**, with x\_i the mole fraction of gas i

```latex
P_i = x_i P \qquad \mu = \sum_i x_i\,\mu_i
```

**Surface air density and scale height.** R\_gas = 8.314 J mol⁻¹ K⁻¹; μ in kg/mol; T\_s is surface temperature.

```latex
\rho_{air} = \frac{P\mu}{R_{gas}T_s} \qquad H = \frac{R_{gas}T_s}{\mu g}
```

**Pressure at altitude** (isothermal approximation)

```latex
P(z) = P\,e^{-z/H}
```

**Gas retention.** A gas stays for billions of years when its mean thermal speed at the exobase is below one-sixth of escape velocity. m\_i is the molecule's mass in kg and k = 1.381×10⁻²³ J/K.

```latex
\bar{v}_i = \sqrt{\frac{8kT_{exo}}{\pi m_i}} \qquad \text{retained if } \bar{v}_i < \tfrac{1}{6}v_{esc}
```

### Climate

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Equilibrium temperature | Δ | From Orbiting bodies |
| Greenhouse optical depth (τ) | D or Δ (greenhouse group) | Earth 0.83, Mars 0.13, Venus about 130, airless 0 |
| Greenhouse effect | Δ | Warming above equilibrium, in K |
| Average surface temperature | Δ\* |  |
| Liquid water possible | Δ | Yes or no |
| Ocean coverage | O | Fraction of surface |

**Surface temperature** (gray atmosphere, Eddington approximation)

```latex
T_s = T_{eq}\left(1 + \tfrac{3}{4}\tau\right)^{1/4} \qquad \Delta T_{greenhouse} = T_s - T_{eq}
```

The editor can also run this backwards: if the user pins T\_s, derive τ.

**Alternative greenhouse inputs.** Any one of τ, T\_s, ΔT or the greenhouse factor φ = T\_s/T\_eq fixes the group.

```latex
\tau = \tfrac{4}{3}\left(\phi^4 - 1\right) \qquad \phi = \frac{T_s}{T_{eq}} = \left(1 + \tfrac{3}{4}\tau\right)^{1/4} \qquad T_s = T_{eq} + \Delta T
```

φ below 1 (or ΔT below 0) would need negative τ and is shown as an error.

**Liquid water possible** when surface pressure is above water's triple point (611.7 Pa) and T\_s lies between freezing and the boiling point at that pressure (capped at the critical point, 647 K). ΔH\_vap = 40,660 J/mol.

```latex
T_{boil} = \left(\frac{1}{373.15\,\mathrm{K}} - \frac{R_{gas}\ln(P/101325\,\mathrm{Pa})}{\Delta H_{vap}}\right)^{-1} \qquad 273.15\,\mathrm{K} < T_s < T_{boil}
```

### Interior activity

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Tidal response (k₂/Q) | O | Default 0.003 rocky, 0.015 molten (Io-like), 0.003 icy with ocean |
| Tidal heating power | Δ | Requires a parent and e > 0 |
| Tidal surface heat flux | Δ | Earth's total internal heat flow is about 0.09 W/m² |
| Volcanically active | D | Suggested when tidal flux is high |
| Magnetic field | O |  |

**Tidal heating** of a synchronously rotating satellite (Peale et al. 1979). M is the parent's mass, R the satellite's radius, n = 2π/T\_orb.

```latex
\dot{E}_{tide} = \frac{21}{2}\,\frac{k_2}{Q}\,\frac{G M^2 R^5 n\, e^2}{a^6} \qquad F_{tide} = \frac{\dot{E}_{tide}}{4\pi R^2}
```

## Minor bodies

Minor bodies are held together by material strength, so they are not round. Their mass is often unknown, so the user may give size and density instead.

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Subtype | D | Asteroid, comet, small moon |
| Semi-axes a ≥ b ≥ c | D | Three half-lengths of the body |
| Density | D or Δ | Defaults by type below |
| Mass | D or Δ | Define either mass or density; the other is derived |
| Mean radius | Δ |  |
| Surface gravity, escape velocity | Δ | Approximate; real values vary across the surface |
| Spin limit | Δ | Fastest rotation a rubble pile survives |
| Comet activity distance | Δ | Comets only |
| Belt or family membership | O |  |

**Default densities**

| Type | Density (kg/m³) |
| --- | --- |
| Comet nucleus | 500 |
| Carbonaceous (C-type) | 1,200 |
| Stony (S-type) | 2,700 |
| Metallic (M-type) | 4,000 |

**Volume, mean radius and mass**

```latex
V = \tfrac{4}{3}\pi abc \qquad R_{mean} = (abc)^{1/3} \qquad M = \rho V
```

Surface gravity and escape velocity use the All bodies formulas with R\_mean.

**Spin limit.** Rubble-pile bodies larger than a few hundred meters fly apart if they spin faster than this; about 2.3 hours at 2,000 kg/m³. Warn when the rotation period is shorter.

```latex
P_{min} = \sqrt{\frac{3\pi}{G\rho}}
```

**Comet activity distance.** Water ice starts to sublimate within about 3 AU of a Sun-like star; scale by luminosity. Comets inside this distance get a coma and tail.

```latex
d_{active} \approx 3\,\mathrm{AU}\times\sqrt{L}
```

**Suggest Terrestrial** when the mean radius is above about 200 km for icy bodies or 300 km for rocky ones. Bodies around that size pull themselves round.

## Belts and rings

A belt or ring is a population of small bodies stored as one entry. Rings orbit inside the parent's Roche limit; belts orbit outside it.

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Parent | D |  |
| Kind | D | Ring or belt |
| Inner radius, outer radius | D |  |
| Total mass | D |  |
| Composition | D | Ice, rock, carbonaceous, metal, mixed; sets particle density |
| Thickness | O |  |
| Inclination | D | Rings default to the parent's equator |
| Named members | O | Links to minor bodies in the belt |
| Surface density | Δ |  |
| Orbital period at each edge | Δ | Same formula as Orbiting bodies |
| Resonance gaps | Δ | From massive siblings |
| Roche check | Δ | Inside or outside the parent's Roche limit for this composition |

**Surface density**

```latex
\Sigma = \frac{M_{belt}}{\pi\left(r_{out}^2 - r_{in}^2\right)}
```

**Resonance gap locations.** For a massive sibling at distance a\_s, a p:q resonance (p orbits of the belt material per q orbits of the sibling) falls at the distance below. Jupiter's 3:1 resonance gives the Kirkwood gap at 2.5 AU. Check p:q = 2:1, 3:1, 5:2 and 7:3 inside the sibling's orbit. Outside it, q is larger than p: Neptune's Plutinos sit at p = 2, q = 3, which gives 39.4 AU.

```latex
a_{res} = a_s\left(\frac{q}{p}\right)^{2/3}
```

## Traits

Traits are tags shown on a body's card. Most are derived so they stay consistent with the numbers; a few are worldbuilding choices.

| Trait | Provenance | Applies to | Rule |
| --- | --- | --- | --- |
| Tidally locked | Δ | Orbiting bodies | Rotation mode is locked |
| Spin–orbit resonance | Δ | Orbiting bodies | Rotation mode is resonant; shows p:q |
| Tidally heated | Δ | Terrestrial, minor body | Tidal surface flux above 0.04 W/m² |
| Differentiated | Δ\* | Terrestrial, minor body | Mean radius above about 200 km |
| Ringed | Δ | Any | Has a ring child |
| Liquid water possible | Δ | Terrestrial | See Climate |
| In habitable zone | Δ | Orbiting bodies | Distance to star between the zone's edges (a moon uses its planet's orbit) |
| Habitable | D | Terrestrial | User decision; the editor shows the physical checks next to it |
| Volcanically active | D | Terrestrial | Suggested when tidally heated or young and large |
| Captured | Δ\* | Orbiting bodies | From formation origin; suggested for retrograde, highly inclined or eccentric moons |
| Pulsar | D | Neutron star |  |
| Flare star | Δ\* | Star | Default for M dwarfs |
| Inflated | Δ | Giant | Pinned radius above the fitted radius by more than 20% |
| Binary-like | Δ | Orbiting bodies | Barycenter lies outside the parent's radius |

## Validation

Validation has three tiers. Hard errors block saving because the single-center model breaks. Warnings flag unstable or implausible setups but allow them. Hints only suggest. Bodies with Formation Origin set to *artificial*, or with a "handwave" flag, show no warnings or hints.

Mass ratios are not limited directly. Stability depends on mass and distance together, which the Hill and barycenter checks capture. Real systems already exceed simple ratio limits: Charon is 12% of Pluto's mass and the Moon is 1.2% of Earth's.

### Hard errors

| Check | Condition |
| --- | --- |
| Satellite heavier than parent | m ≥ M |
| Periapsis inside the parent | a(1 − e) ≤ R\_parent (for giants, add a margin for the atmosphere; for black holes, use r\_ISCO) |
| Outside the parent's Hill sphere | a(1 + e) > r\_H of the parent (it would orbit the grandparent instead) |
| Sibling orbits cross | apoapsis of the inner body ≥ periapsis of the outer body, unless both are marked resonant |
| Impossible composition | Derived CMF > 1, or W outside 0–1 |
| Mole fractions don't add up | Sum differs from 1 by more than 0.001 |

### Warnings

**Long-term stability inside the Hill sphere** (Domingos et al. 2006). Moons beyond a\_crit are stripped over time. e\_p is the parent's eccentricity and e\_s the satellite's. Use r\_H without the (1 − e) factor here, since the eccentricity terms already account for it.

```latex
a_{crit}^{pro} \approx 0.4895\,r_H\,(1 - 1.0305e_p - 0.2738e_s) \qquad a_{crit}^{retro} \approx 0.9309\,r_H\,(1 - 1.0764e_p - 0.9812e_s)
```

**Inside the Roche limit.** Periapsis below d\_Roche (see Orbiting bodies). Offer to convert the body into a ring.

**Crowded siblings.** Neighbors closer than about 10 mutual Hill radii tend to destabilize over billions of years.

```latex
r_{H,m} = \left(\frac{m_1 + m_2}{3M}\right)^{1/3}\frac{a_1 + a_2}{2} \qquad \Delta = \frac{a_2 - a_1}{r_{H,m}} \ge 10
```

**Binary-like pair.** The barycenter lies outside the parent's radius (d\_bary > R\_parent). The single-center Keplerian model gets noticeably inaccurate around m/M > 0.1. Always using M + m in the period formula removes most of the error.

**Orbital decay direction.** A prograde moon inside the parent's synchronous orbit spirals inward over time (like Phobos); one outside spirals outward (like the Moon). Retrograde moons always spiral inward. Show this as a note. Warn when inward decay would reach the Roche limit within the system's age, using the drift rate below, where k₂/Q is the parent's tidal response (Earth about 0.02, giants about 10⁻⁵) and n = 2π/T\_orb; the sign is negative inside r\_sync.

```latex
\frac{da}{dt} = \pm\,3\,\frac{k_2}{Q}\,\frac{m}{M}\left(\frac{R}{a}\right)^5 n\,a
```

**Sub-satellites.** The Hill checks cover most cases, but tides also push submoons outward. Long-lived submoons need a large host moon (about 1,000 km radius or more) far from its planet (Kollmeier & Raymond 2019).

**Fast-spinning rubble pile.** A minor body rotates faster than P\_min (see Minor bodies).

**Atmosphere can't be held.** A listed gas fails the retention check (see Atmosphere).

**Out-of-range bodies.** Star mass outside 0.08–150 solar masses; white dwarf above 1.44 solar masses; neutron star outside about 1.1–2.3; a giant denser than rock (above about 3,500 kg/m³ for gas giants); a terrestrial body above about 10 Earth masses.

### Plausibility hints

| Hint | Condition |
| --- | --- |
| Moon system unusually heavy for a native origin | Total mass of a giant's native moons above about 10⁻⁴ of the giant's mass (Canup & Ward 2006); suggest impact or capture |
| Looks captured | A moon marked native is retrograde, inclined more than about 30°, or has e > 0.3 |
| Would likely have become a giant | Terrestrial body above about 10 Earth masses near or beyond the frost line |
| Hot giant | Giant with T\_eq above about 1,000 K; suggest an inflated radius |
| Icy world too close in | Icy label with T\_s above 273 K and no atmosphere |
| Habitable zone mismatch | Habitable is set, but Liquid water possible is false |
| Star has ended | System age exceeds the star's lifetime; offer conversion to a remnant |

## Display, constants and future extensions

### Body card display

Each item shows only when the body has the component it needs.

| Display item | Source | Shown for |
| --- | --- | --- |
| Class, subtype, composition label | All bodies, Terrestrial | All |
| Spectral type, color | Stars, remnants | Luminous bodies |
| Orbital period | Orbiting bodies | Orbiting bodies |
| Rotation period, solar day | All bodies, Orbiting bodies | All |
| Inclination, axial tilt | Orbiting bodies | Orbiting bodies |
| Tropics, polar circles | Orbiting bodies | Terrestrial, giants |
| Albedo | Terrestrial | Terrestrial |
| Greenhouse effect | Climate | Terrestrial with an atmosphere |
| Average surface temperature | Climate | Terrestrial (giants show 1-bar temperature) |
| Surface pressure, air density | Atmosphere | Terrestrial with an atmosphere |
| Atmospheric composition | Atmosphere | Terrestrial, giants |
| Surface gravity, escape velocity | All bodies | All except black holes and belts |
| Habitable zone, frost line | Stars | Luminous bodies |
| Moons | Tree | All with children |
| Traits | Traits | All |
| Validation warnings | Validation | All |

### Constants

| Constant | Value |
| --- | --- |
| Gravitational constant G | 6.674×10⁻¹¹ m³ kg⁻¹ s⁻² |
| Speed of light c | 2.998×10⁸ m/s |
| Stefan–Boltzmann σ | 5.670×10⁻⁸ W m⁻² K⁻⁴ |
| Boltzmann k | 1.381×10⁻²³ J/K |
| Gas constant R\_gas | 8.314 J mol⁻¹ K⁻¹ |
| Astronomical unit | 1.496×10¹¹ m |
| Solar mass, radius, luminosity, T\_eff | 1.989×10³⁰ kg, 6.957×10⁸ m, 3.828×10²⁶ W, 5,772 K |
| Jupiter mass, mean radius | 1.898×10²⁷ kg, 6.9911×10⁷ m |
| Earth mass, mean radius | 5.972×10²⁴ kg, 6.371×10⁶ m |

### Future extensions

- **Binary stars.** About half of Sun-like stars have a companion. Add a "binary barycenter" node with two children. Planets can orbit one star if they stay within roughly a fifth to a half of the binary separation, or both stars if they stay beyond about 2–4 times it (Holman & Wiegert 1999).
- **Positions at a date.** With ω, Ω and M₀ defined, solve Kepler's equation E − e sin E = M for an orrery view.
- **Seasons and climate by latitude.** Daily insolation by latitude and season from tilt and orbit, for climate maps.
- **Stellar activity model.** Derive rotation from age (spin-down, roughly P\_rot ∝ t^0.5), then Rossby number, X-ray and UV luminosity (saturating near 10⁻³ of bolometric luminosity for fast rotators), magnetic field and wind mass loss. These feed atmospheric loss on close-in planets. They are outputs, not alternative inputs.

### References

- Burrows & Liebert 1993, giant and brown dwarf cooling
- Canup & Ward 2006, satellite system mass ratios
- Chen & Kipping 2017, mass–radius relations
- Domingos, Winter & Yokoyama 2006, satellite stability inside the Hill sphere
- Fortney, Marley & Barnes 2007, planetary radii by composition
- Gough 1981, solar luminosity evolution
- Hayashi 1981, frost line
- Holman & Wiegert 1999, planets in binary systems
- Kollmeier & Raymond 2019, submoons
- [Kopparapu et al. 2014](https://arxiv.org/abs/1404.5292), habitable zone coefficients
- Mestel 1952, white dwarf cooling
- Nauenberg 1972, white dwarf mass–radius relation
- Peale, Cassen & Reynolds 1979, tidal heating

## Implementation notes

Lorebat's resolutions where this spec and its editor didn't meet are listed in [Spec gaps](./design/astronomy.md#spec-gaps).
