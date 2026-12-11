# Decisions: astronomy

## Astronomy module spec

*Dec 10, 2026 · [Astronomy module spec](../astronomy/physics/README.md), [astronomy](../astronomy/physics/README.md), [data model](../format/data-model/bodies.md), [specification](../format/versioning.md), [checks](../requirements/checks.md#bodycycle)*

- **Question.** How does Lorebat adopt the Astronomy module spec, which models bodies by class and solves groups of values from any valid set of inputs?
- **Decision.** Literally.
  - **No system node.** Each system is a tree around one central body, whose `parent` is null and which holds the system's `age`. The project's systems are its central bodies.
  - **Classes.** A body's `kind` becomes a `class` (star, remnant, giant, terrestrial, minor, belt) and `subtype`, which decide which fields it may have.
  - **Pinned, default, derived.** Values are stored in groups (bulk, orbit, spin, climate). The user's pins are kept in edit order; template values are defaults. When a group is over-determined, a default gives way first, then the oldest pin.
  - **Quantities** are `{ m, e, unit }`: an integer mantissa, a power of ten and a unit, exact and read back as typed, so files stay exact and diffable. The unit factors are part of the format.
  - **Never block, just show.** Physical checks come in three tiers, error, warning and hint, and are shown, never stored, and never refuse a save. Handwave and artificial bodies show errors only.
  - **Field help.** Every field name opens a card with its description, provenance, formula (LaTeX rendered to MathML with Temml) and a source.
  - **New command:** `body.convert`, a star to a remnant or a body to a ring, offered by the checks that call for it.
  - **Gaps** where the spec and the editor didn't meet are resolved in the [physics documents](../astronomy/physics/README.md): orientation fields kept, synodic periods derived, moons measured against their planet's year and equator, circumbinary planets dropped until binary barycenters, pins in edit order, `spin.slowBranch`, L/T/Y spectral types.
- **Why.** One source for the physics, shared with whoever wrote the spec, and a solving model that lets a worldbuilder start from whichever values they know.

## Pins are never released

*Dec 11, 2026 · [astronomy](../astronomy/view.md)*

- **Question.** What should typing do when the pins already fix a value?
- **Decision.** Nothing: the field is read-only until a pin is undone. Template defaults still give way.
- **Why.** Releasing the oldest pin threw away a value the user had chosen.
- **Supersedes** "then the oldest pin" in [Astronomy module spec](#astronomy-module-spec).
