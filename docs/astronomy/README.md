# Astronomy

The Astronomy tab is where a project's solar systems are designed. It holds the bodies of a world's sky, computes what follows from them (periods, distances, day lengths, light, climate, stability), and gives calendars their astronomical characteristics: each calendar counts the solar days of the world it is kept on, and takes its years and months from the bodies it names ([Calendars](../format/calendars/astronomical.md)).

The [physics](./physics/README.md) documents define the body classes, every field, the formulas and models, the solving model and the validation checks. The rest of this folder says how Lorebat realises them. What isn't built is in [astronomy requirements](../requirements/astronomy.md).

- **A tab of its own,** between the wiki and the timeline in the menu bar (`#/a`).
- **A system is a tree.** Each system has one central body (a star, usually) with no parent and no orbit. It holds the system's `age`. Everything else orbits it, or orbits something that does. A project may hold several systems, its root bodies.
- **Six classes.** A body is a star, a stellar remnant, a giant, a terrestrial body, a minor body, or a belt or ring. Each has subtypes ([Body classes](./physics/body-classes.md)), and its class decides which components it has: bulk, orbit, spin, light, atmosphere, climate, interior, belt.
- **Pinned, default, derived.** Each group of related values (a star's mass, radius, luminosity and temperature; an orbit's a, T, e, periapsis and apoapsis; a planet's mass, radius, CMF and W …) is solved from any valid set of inputs. An input is *pinned* when the user typed it, or *default* when it came from the body's template. Every other value is *derived*. A body stores its pins and defaults, in edit order, never its derived values.
- **Never block, just show.** No physical check refuses a save. Checks are shown in three tiers: errors (red), warnings and hints. Handwave and artificial bodies show errors only.
- **Every field explains itself.** Clicking a field name opens a card with a short description, its provenance (direct, derived, estimated by a model, or optional), the formula rendered as math, and a link to a source.
- **Calendars read bodies through exact cycles.** A calendar's year and month come from the bodies it names, rounded to billionths of a day before the calendar kernel sees them, so calendar arithmetic stays exact ([Tie to the timeline](./calendars.md)).
- **Scope.** Two-body Keplerian orbits around a parent (patched conics). No n-body simulation and no binary barycenters yet.

## Documents

| Document | Covers |
| --- | --- |
| [View](./view.md) | The tab: toolbar, orrery, 3D, inspectors, calculators |
| [Solving](./solving.md) | How the engine solves a system, and templates |
| [Frames](./frames.md) | Orientation and reference frames |
| [Sky and eclipses](./sky-and-eclipses.md) | What is seen from a body |
| [Calendars](./calendars.md) | How calendars read bodies |
| [Field help](./field-help.md) | The card behind each field name |
| [Physics](./physics/README.md) | Classes, formulas and validation |

The stored entity is [Body](../format/data-model/bodies.md).
