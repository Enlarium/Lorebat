# Solving a system

`solve(records)` in `kernels/orbits/system.ts` walks each tree from its root and, per body:

1. **Bulk**, by class (`stars.ts`, `remnants.ts`, `giants.ts`, `terrestrial.ts`, `minor.ts`; belts in `system.ts`), from the group's inputs.
2. **Orbit** (`derived.ts`, `kepler.ts`): the shape group, then periods, apsides (named after the parent: perihelion, periastron, perigee, perijove), Hill sphere, Roche limit, synodic periods.
3. **Spin**: free, locked or resonant rotation, the solar day on the right branch, tropics and polar circles.
4. **Light**: the nearest luminous ancestor, flux with √(1 − e²), equilibrium temperature, then the class's climate and atmosphere.
5. **Shape and traits** (`traits.ts`), then the checks (`validate.ts`).

**Groups.** `groups.ts` declares each group's fields and valid pin sets, enumerated once, and exports them for the editor. `effectiveInputs` takes the stored inputs; while they over-determine the group it drops defaults first, then the oldest pin, preferring a drop that leaves a valid set. Where no closed form exists the solver falls back to Brent's method (`brent.ts`) bracketed by the field's range.

**Solved values.** `BodyDerived.values[id]` is `{ value, state, model? }`. `model` is what the model alone would give, so a pinned value more than 25 % from it is flagged.

**Checks** (`validate.ts`) follow the spec's [Validation](./physics/validation.md): errors (mole fractions, heavier than the parent, inside the parent, outside the Hill sphere, orbits that cross …), warnings (unstable by Domingos et al., inside the Roche limit, tidal decay, submoons, crowding …) and hints (plausible ranges, should be round, habitable without water …). Some offer a fix: a star that has outlived its lifetime can become a remnant, and a body inside its parent's Roche limit a ring (`body.convert`).

## Templates

New bodies start from a template per class and subtype (Sun, Earth, Moon, Jupiter, ice giant, brown dwarf, white dwarf, neutron star, black hole, asteroid, comet, small moon, belt, ring), whose values are defaults. Changing a body's class starts it from the new class's template, keeping its name, parent, orbit and notes.

## Engine

- **Kernel.** `kernels/orbits` is pure: units and decimals, Kepler orbits, the groups, the models by class, `solve`, the checks, traits, templates, labels and the help catalog, exported as `@lorebat/engine/orbits`. `model/bodies.ts` solves each system once, in SI units. `model/cycles.ts` turns a calendar's bodies into exact cycles.
- **Commands.** The `body.*` [commands](../app/commands.md).
- **Frames, sky and eclipses.** `orientation.ts`, `frames.ts`, `sky.ts` and `eclipses.ts`, pure like the rest.
- **Queries.** The `astronomy.*` [queries](../app/queries.md#catalog).
