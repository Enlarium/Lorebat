# Astronomy — Design Spec

Dec 10, 2026 · Rebuilt on the [Astronomy module spec](../Astronomy%20module%20spec.md): body classes, solving groups, field help

## Overview

The Astronomy tab is where a project's solar systems are designed. It holds the bodies of a world's sky, computes what follows from them (periods, distances, day lengths, light, climate, stability), and gives calendars their astronomical characteristics: each calendar counts the solar days of the world it is kept on, and takes its years and months from the bodies it names ([Calendars](../format/calendars.md#astronomical-characteristics)).

**The physics is the module spec's.** [Astronomy module spec](../Astronomy%20module%20spec.md) defines the body classes, every field, the formulas and models, the solving model and the validation checks. This document says how Lorebat realises it, and where it departs from it ([Spec gaps](#spec-gaps)).

- **A tab of its own,** between the wiki and the timeline in the menu bar (`#/a`), with editors in the Editors column like every viewport.
- **A system is a tree.** Each system has one central body (a star, usually) with no parent and no orbit. It holds the system's `age`. Everything else orbits it, or orbits something that does. A project may hold several systems, its root bodies.
- **Six classes.** A body is a star, a stellar remnant, a giant, a terrestrial body, a minor body, or a belt or ring. Each has subtypes ([Body classes](../Astronomy%20module%20spec.md#body-classes)), and its class decides which components it has: bulk, orbit, spin, light, atmosphere, climate, interior, belt.
- **Pinned, default, derived.** Each group of related values (a star's mass, radius, luminosity and temperature; an orbit's a, T, e, periapsis and apoapsis; a planet's mass, radius, CMF and W …) is solved from any valid set of inputs. An input is *pinned* when the user typed it, or *default* when it came from the body's template. Every other value is *derived*. A body stores its pins and defaults, in edit order, never its derived values.
- **Never block, just show.** No physical check refuses a save. Checks are shown in three tiers: errors (red), warnings and hints. Handwave and artificial bodies show errors only.
- **Every field explains itself.** Clicking a field name opens a card with a short description, its provenance (direct, derived, estimated by a model, or optional), the formula rendered as math, and a link to a source.
- **Calendars read bodies through exact cycles.** A calendar's year and month come from the bodies it names, rounded to billionths of a day before the calendar kernel sees them, so calendar arithmetic stays exact ([Tie to the timeline](#tie-to-the-timeline)).
- **Scope.** Two-body Keplerian orbits around a parent (patched conics). No n-body simulation and no binary barycentres yet.

## Bodies

The entity type `body`, in `bodies/`, at format 0.0.8 ([data model](../format/data-model.md#body)). A body can be the subject of a wiki article, like a place.

| Field | Notes |
| --- | --- |
| `name`, `aliases`, `article` | As every named entity. |
| `class`, `subtype` | One of the six classes and, where it has them, its subtype ([Body classes](../Astronomy%20module%20spec.md#body-classes)). |
| `parent` | The body it orbits, or null for a system's central body. Parents form trees with no loops. |
| `origin`, `handwave` | Formation origin (native, captured, impact, accreted, artificial) and the handwave flag, which quiets all but errors. |
| `age` | The central body only: the system's age, inherited by every body in it. |
| `bulk` | The class's bulk group: mass, radius, luminosity, temperature, CMF, W, density, semi-axes, as the class has them, with `pinned` (and `defaults`) in edit order. |
| `orbit` | Every body but a central one: a, T, e, periapsis, apoapsis (any valid pair) with `pinned`, then inclination, ascending node, argument of periapsis, mean anomaly at `epoch`, an instant in SI seconds. A moon's inclination is measured from its parent's equator. |
| `spin` | Rotation mode (free, locked, or a p:q resonance), sidereal period or solar day, `slowBranch`, axial tilt, `tiltDirection`, `primeMeridian`. A tilt above 90° is retrograde rotation. |
| `metallicity`, remnant fields | Stars: [Fe/H]. White dwarfs: cooling age. Neutron stars: magnetic field, pulsar. Black holes: spin a\*, accretion rate, efficiency η. |
| `albedo`, `atmosphere`, `climate`, `interior`, `oceanCoverage` | Terrestrial bodies (and giants, as the spec gives them): gases by volume with pressure; the greenhouse group τ, T_s, ΔT and the heat-redistribution factor; k₂/Q, k and internal heat. |
| `belt` | Belts and rings: inner and outer radius, mass, composition, thickness, inclination. |
| `traits` | The traits the user sets for the class (habitable, volcanic …); derived traits are computed. |
| `appearance`, `notes`, `features` | Words: colours and clouds, composition notes, features. |

**Quantities.** Each value is an exact decimal with its unit, `{ m, e, unit }`, read back exactly as typed ([specification](../format/specification.md#quantities)). Switching an input's unit converts what is typed. Shares are typed as fractions or in percent and stored as fractions.

**Templates.** New bodies start from a template per class and subtype (Sun, Earth, Moon, Jupiter, ice giant, brown dwarf, white dwarf, neutron star, black hole, asteroid, comet, small moon, belt, ring), whose values are defaults. Changing a body's class starts it from the new class's template, keeping its name, parent, orbit and notes.

## Solving

`solve(records)` in `kernels/orbits/system.ts` walks each tree from its root and, per body:

1. **Bulk**, by class (`stars.ts`, `remnants.ts`, `giants.ts`, `terrestrial.ts`, `minor.ts`; belts in `system.ts`), from the group's inputs.
2. **Orbit** (`derived.ts`, `kepler.ts`): the shape group, then periods, apsides (named after the parent: perihelion, periastron, perigee, perijove), Hill sphere, Roche limit, synodic periods.
3. **Spin**: free, locked or resonant rotation, the solar day on the right branch, tropics and polar circles.
4. **Light**: the nearest luminous ancestor, flux with √(1 − e²), equilibrium temperature, then the class's climate and atmosphere.
5. **Shape and traits** (`traits.ts`), then the checks (`validate.ts`).

**Groups.** `groups.ts` declares each group's fields and valid pin sets, enumerated once, and exports them for the editor. `effectiveInputs` takes the stored inputs; while they over-determine the group it drops defaults first, then the oldest pin, preferring a drop that leaves a valid set. Where no closed form exists the solver falls back to Brent's method (`brent.ts`) bracketed by the field's range.

**Solved values.** `BodyDerived.values[id]` is `{ value, state, model? }`. `model` is what the model alone would give, so a pinned value more than 25 % from it is flagged.

**Checks** (`validate.ts`) follow the spec's [Validation](../Astronomy%20module%20spec.md#validation): errors (mole fractions, heavier than the parent, inside the parent, outside the Hill sphere, orbits that cross …), warnings (unstable by Domingos et al., inside the Roche limit, tidal decay, submoons, crowding …) and hints (plausible ranges, should be round, habitable without water …). Some offer a fix: a star that has outlived its lifetime can become a remnant, and a body inside its parent's Roche limit a ring (`body.convert`).

## Orientation

- **Pole.** `axialTilt` leans the north pole from the orbit's normal. `tiltDirection` says which way: the true anomaly at which the body is at its northern summer solstice, where the north pole leans most toward what it orbits. The pole is cos(tilt)·n̂ − sin(tilt)·û(tiltDirection), with n̂ the orbit's normal and û(ν) the direction of true anomaly ν in the orbit plane. A central body uses the system's axes as its orbit plane. Without precession the pole is fixed in space.
- **Equinox.** The equator crosses the orbit plane along û(tiltDirection + 90°): the direction of the light at the northern spring equinox, which is the body's right ascension 0.
- **Rotation.** `primeMeridian` is the prime meridian's angle east of the equinox at the spin epoch, the orbit's `epoch` (or t = 0 without one). It turns once per sidereal period; a tilt above 90° makes the rotation retrograde. Both fields default to 0.

## Frames

Every position is first computed in its system's frame: the central body at the origin, z along the reference plane's normal. A planet's orbit lies in that frame; a moon's lies in its parent's equatorial frame (the spec measures its inclination from the parent's equator), so its offset is rotated by the parent's equatorial axes before it is added. The kernel's `frames.ts` places other frames at an instant, each an origin and three axes in that frame:

| Frame | Origin | Axes | Spherical coordinates |
|---|---|---|---|
| `system` | the central body | the reference plane, z up | — |
| `orbital` | a body | x to periapsis, z along the orbit's normal | — |
| `equatorial` | a body | x to the equinox, z to the north pole; inertial | right ascension, declination |
| `fixed` | a body | x to the prime meridian, z to the north pole; turning | longitude, latitude |
| `topocentric` | a place on a body (latitude, longitude, on its radius) | east, north, up | azimuth from north through east, altitude |

`pointIn` moves a point into a frame (translate, then rotate) and `pointOut` back; `directionIn` only rotates, for directions at infinity such as the light of other stars. A frame that needs a body's rotation can't be placed until its rotation is known.

## Sky and eclipses

- **Sky.** `skyOf` gives a body as seen from a frame's origin: its direction, distance and angular radius (asin(R / d)), its phase angle and lit share ((1 + cos φ) / 2) under its light, and its elongation from the observer's own light. A body's light is the nearest luminous body it orbits. Light-time and aberration are ignored and bodies are spheres.
- **One primitive.** An eclipse is a near disc over a far one seen from a point: `discOverlap` classifies the overlap as partial, annular or total and gives the share of the far disc covered (the area of the lens between the two circles). A solar eclipse is a moon over the light seen from its planet; a lunar eclipse is the planet over the light seen from the moon, which is the moon in the planet's shadow; a transit is an inner planet over the light seen from an outer one.
- **Anywhere on the body.** Seen from a body's centre, contact is widened by the body's angular radius as seen from the near body (parallax), so an eclipse visible from any place on it is found. Its type and coverage are those at the best place, approximated by taking the parallax off the separation and measuring the near body from the nearest point of the surface. From a given place (a topocentric frame) nothing is widened.
- **Search.** `findEclipses` samples each pairing's separation 64 times per synodic period, refines each closest approach by golden-section search, and when it dips below contact, finds first and last contact by bisection. It stops after 400 000 samples or 500 results and says how far it got.

## Tie to the timeline

- **Instants.** The timeline and astronomy share one clock: instants, whole SI seconds from t = 0. Every position, sky and eclipse is computed at an instant, and every period is in seconds, so no world's day is built into either. There is no home world.
- **Each calendar's day.** A calendar counts the mean solar days of the world it is kept on: its `body`, or for a lunar calendar without one, its satellite's parent. Calendars on different worlds count different days over the same instants. A moon's solar day is measured against its planet's year, as the spec says. A world without a solar day, tidally locked or without a spin, keeps no calendar.
- **Years and months.** A calendar names `body`, a body orbiting its light, whose orbital period is its year, and `satellite`, a body orbiting it, whose synodic period is its month ([Calendars](../format/calendars.md#astronomical-characteristics)). Their reference instants come from the orbits' mean longitudes: the year's when the body's is 0, the month's at mean conjunction. Both are picked in the Calendars editor.
- **Edits move calendars.** A body edit, a new parent, or a new or deleted body that changes a calendar's day is a calendar edit of that calendar, and one that changes a year or month is a calendar edit of every mean calendar that follows it: the engine refuses it with `needsMode` until the user chooses keep labels or keep moments, as for a calendar edit. A body a calendar follows or is kept on can't be deleted, and a change that leaves a calendar without a year, month or day is refused. Nothing changes the timeline silently.
- **Units.** Periods are shown and typed in SI units, hours, Earth days of 86 400 s and Julian years; a world's own days appear in the Calendars editor beside the calendars kept on it.
- **Tropical year.** A calendar's year is usually the mean tropical year, which axial precession makes slightly shorter than the orbital (sidereal) period. Precession isn't modelled yet, so a calendar follows the sidereal period; a world that wants the tropical year gives its orbit that period.

## Field help

Every field name in the Body editor and the Body viewer is a button. Clicking it opens a popover card:

- the field's name and symbol, and a short description;
- its provenance: direct, derived, estimated by a model, or optional;
- the formula, LaTeX from the spec rendered to MathML by [Temml](https://temml.org), with a legend for its symbols;
- a link to a source: the paper behind a model, by DOI, or a Wikipedia page for a textbook relation.

The cards come from `kernels/orbits/catalog.ts`: `VALUE_CATALOG` for every derived value, `FIELD_CATALOG` for every stored field, and `helpFor(id)`, shared by the UI and the wiki panel. A test renders every formula through Temml and checks that every editor field has a card.

## Display

The Display holds the orrery (or the 3D view) and, under it, the list of bodies. Everything else opens in the right column from the left column's three groups: **editors**, offered only in Edit mode, and **viewers** and **calculators**, offered in both modes.

- **Toolbar.** The system picker (with more than one root body), step back, play and step forward, the step size, the shown instant, the display calendar (saved in `view.json` as `display.astronomy`), Now and the scale. No world's day is built in. With a display calendar, the steps are its own hour (a 24th of its day), day, ten days, mean month and mean year, and the instant shows as its date and local time; clicking the date opens a date input in that calendar. With none, the steps run from 100 s to 1 Gs and the instant is typed and shown on the counter in SI seconds with metric prefixes (`t = 12.3456 Ms`).
- **Orrery.** A top-down SVG centred on the selected body (a selected belt or ring centres its parent), at the shown instant: every orbit related closely enough to it, faded by how closely. Its own orbit is relation 1; its satellites' and its siblings' are 2; each step farther through the tree from it or its parent adds one, and orbits past 6 are not drawn. A central body has no orbit, so its satellites' are 1. The scale fits its own orbit and its satellites'; farther orbits run off the edge. The selected body's orbit is gold; a selected belt or ring is gold and its parent's orbit stays plain. Dots are sized by class and drawn for every body on a drawn orbit and what it orbits, faded as their orbits; belts and rings are bands around their parent, faded the same way; the habitable zone is drawn only around the centred body. Distances are drawn to scale or on a log scale, mapped radially from the centred body. The selected body is ringed, and a body with warnings has a dashed orbit. Each orbit line starts and ends at its body's place at the instant, with its steps halving toward it, so the line runs through the body however far it is zoomed. The 3D view centres and draws orbits, belts, rings and the habitable zone the same way, each belt and ring built in metres and mapped point by point like the orbits, so it lines up with the bodies in it (lopsided away from the centred body, as orbits are).
- **List of bodies.** Under the orrery: the system's bodies as an indented table, nearest first under each parent: type, distance (or a belt's radii), year, eccentricity, day, mass (the total for the central body), and a warning mark, bold for errors.
- **Editors.**
  - **System:** the central body's name and the system's age. With no system, it creates one from the Sun's template.
  - **Body:** the selected body's class and subtype, parent, origin and handwave flag, then its components as sections (Core and bulk or Belt, Light, Orbit, Rotation, Surface and climate or Atmosphere, Interior, Notes, Traits).
    - Each value shows its state: pinned in bold with a lit 📌, default in italics, derived greyed as a placeholder.
    - Typing a value pins it; if the group is then over-determined, the value that gives way (a default first, else the oldest pin) is named on the pin button beforehand and cleared. Unpinning leaves the value derived when the group still holds without it, else restores the template's default.
    - The draft is solved with the rest of the system as the user types; the Body viewer follows, and a notice says how many other orbits the edit moves.
    - Checks that offer a fix (a star past its lifetime, a body inside its parent's Roche limit) show it as a button.
- **Viewers.**
  - **System:** the central body, the age, the bodies counted by class, the total mass, and each body with warnings.
  - **Body:** every value by section, in a unit fit for its size with a familiar one beside it, its state badge (solved, default or 📌 pinned, ⚠ when pinned more than 25 % from the model), its traits, and its checks sorted by tier. Value names open the field help.
- **Calculators.** Distance, Sky position and Occultations, each following the shown instant.
- **3D.** A Top-down / 3D switch. Bodies are drawn as spheres, sized by class or at their true size; stars, white dwarfs, neutron stars and brown dwarfs glow in their blackbody colour; a black hole is a dark disc at its event horizon; belts and rings are translucent bands, picked by a click on them where no body is near.
- **Wiki.** A body's page has a structured panel: type, what it orbits, what orbits it, physical values including the month, and traits.

## Engine

- **Kernel.** `kernels/orbits` is pure: units and decimals, Kepler orbits, the groups, the models by class, `solve`, the checks, traits, templates, labels and the help catalog, exported as `@lorebat/engine/orbits`. `model/bodies.ts` solves each system once, in SI units. `model/cycles.ts` turns a calendar's bodies into exact cycles.
- **Commands.** `body.create`, `body.edit` (the whole stored state, one undo step), `body.setParent` (refuses loops and a parent for a central body), `body.convert` (a star to a white dwarf, neutron star or black hole; any body to a ring about its orbit), `body.delete` and `timeline.setHome`. Each takes an optional `mode`, needed when it moves mean calendars.
- **Frames, sky and eclipses.** `orientation.ts`, `frames.ts`, `sky.ts` and `eclipses.ts`, pure like the rest.
- **Queries.** `astronomy.info`, `astronomy.positions`, `astronomy.distance`, `astronomy.sky` and `astronomy.eclipses`. Belts aren't in the sky.

## Spec gaps

Where the module spec and the editor didn't meet, Lorebat does the following (Dec 10). Each is a candidate for the spec itself.

1. **Orientation and epoch.** `spin.tiltDirection`, `spin.primeMeridian` and `orbit.epoch` aren't in the spec, but the sky, eclipses, frames and calendar instants need them. They are kept as optional fields.
2. **Synodic periods.** A moon's month and the synodic period of two siblings are derived values; calendars take their months from them.
3. **A moon's solar day** is measured against its planet's year, as the spec says. Before, it was measured against the moon's own orbit.
4. **A moon's inclination** is measured from its parent's equator, as the spec says. Before, it was measured from the system's plane.
5. **Circumbinary planets** are lost with the system node, until the spec's binary barycentre.
6. **Pin release order.** "The least recently edited pin is released" needs an order that survives reloading: each group stores its pins in edit order, and a default always gives way before a pin.
7. **The slow branch.** A solar day longer than the year has two solutions; `spin.slowBranch` picks the slow one.
8. **Brown dwarfs** keep the spectral types L, T and Y below 2 400 K, where the spec's table stops at M.
9. **Physics is no longer optional.** Templates fill every group, so a body always has a mass; a sky with periods only is no longer possible without them.
10. **Small extras.** `appearance` beside the composition notes, the 18 known gases, and insolation relative to Earth's.
11. **Crossing orbits** are an error unless the bodies are "resonant", but the spec doesn't say how close to a period ratio counts. Lorebat reports every crossing as an error for now, so Neptune and Pluto would be flagged.
12. **Converting a star to a black hole** keeps its mass, as no simple initial–final relation is given for black holes; white dwarfs use Kalirai et al. 2008 and neutron stars 1.4 M☉.

## Open questions

- **Binary barycentres.** Binary stars orbiting their barycentre, with planets around one (S-type) or both (P-type), as the spec's future extension.
- **A shared cursor.** A `timeline.setCursor` command, so moving the instant in either view moves the other.
- **Generated events.** Eclipses, conjunctions and equinoxes as recurrences or materialized events in the timeline.
- **Star map.** Background stars as directions in the system's frame.
- **Seen from a place.** The 3D view from a body's surface, and eclipse searches from one place.
- **Stellar activity.** Spin-down, Rossby number, X-ray and UV luminosity and winds, as outputs (the spec's future extension).
- **Seasons by latitude.** Daily insolation by latitude and season.
- **Precession.** A precession period, so a calendar can follow the tropical year rather than the sidereal one.
