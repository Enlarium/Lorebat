# Solving model

Fields are organized into solving groups. Each group needs a fixed number of user inputs. The editor picks a solver based on which fields the user has pinned, and computes the rest of the group.

## Field states

| State | Set by | Appearance | Editable | Saved |
| --- | --- | --- | --- | --- |
| Pinned | User | Normal text, pin icon filled | Yes | Value and the unit it was typed in |
| Derived | Solver | Grey text, pin icon outlined | Yes, by pinning (see Editing rules) | No; recomputed on load |
| Default | Template, or an unpinned value the group still needs | Italic placeholder | Yes | Yes, marked as default |

The saved pins are the source of truth. SI values are computed for display, never stored, and recomputed whenever anything upstream changes. A new body starts with every group filled with defaults, so all derived values exist from the start.

## Groups

| Group | Fields | Inputs needed | Takes from other groups |
| --- | --- | --- | --- |
| Star | M, L, R, T\_eff, spectral type | 1 on the main sequence; 3 on the giant branch (M plus two of L, R, T\_eff) | System age |
| Bulk (terrestrial) | M, R, ρ, g, v\_esc, CMF, W | 2; 3 when W > 0 | Nothing |
| Bulk (giant, minor body) | M, R, ρ, g, v\_esc | 1 for giants (radius from the fit) or 2 if radius is pinned; 2 for minor bodies | Age (giants) |
| Orbit shape | a, T\_orb, e, r\_peri, r\_apo | 2 | Parent mass, own mass |
| Spin | P\_rot, T\_sol, rotation mode | 1; 0 when locked or resonant | Orbit shape of the body's star-orbiting ancestor, axial tilt |
| Greenhouse | τ, T\_s, ΔT, T\_s/T\_eq | 1 | T\_eq |

## Valid pin sets

- **Star.** On the main sequence, any one of M, L, R, T\_eff or spectral type. The mass fits are monotonic, so each inverts uniquely. On the giant branch, M plus any two of L, R and T\_eff.
- **Bulk.** Any two of M, R, ρ, g, v\_esc and CMF. When W > 0, add a third pin, which must be CMF or W.
- **Orbit shape.** Any two of a, T\_orb, e, r\_peri and r\_apo, except a with T\_orb (they carry the same information).
- **Spin.** P\_rot or T\_sol. Choosing locked or resonant rotation mode removes this group's input.
- **Greenhouse.** Any one of τ, T\_s, ΔT or T\_s/T\_eq.

Each relation is written once as an equation. Common pin sets get closed-form solvers (see the formulas in each body section). Any other valid pin set falls back to a numeric root-finder such as Brent's method, bracketed by the field's allowed range. The list of valid pin sets is computed ahead of time, so the UI knows which fields to offer.

## Solving order

Groups are evaluated as a dependency graph. Within a body: star or bulk, then orbit shape, then spin, then atmosphere and greenhouse. Across the tree, parents solve before children.

- Pins decide what holds still when something upstream changes. A planet with a pinned 365-day year keeps that year when its star's mass changes; its semi-major axis moves instead.
- When an upstream edit changes other bodies' derived values, show a short notice, such as "Changing star mass moved 4 orbits."
- No pin choice may create a cycle between groups. New groups must be checked for this.

## Editing rules

1. Typing into a derived field, or clicking its pin icon, pins it. If the group already has all its inputs, a default among them is released; hovering the pin icon names it. Pins are never released this way: a field they already fix can't be set until one of them is unpinned.
2. Deleting a pinned value releases it to the Default state, keeping its current value so nothing jumps. That frees the group for another pin.
3. Rotation mode is a pin on a choice field. Switching it to locked or resonant releases the spin pin.
4. Values keep the unit the user typed: 24 h stays 24 h, not 23.9999 h after a round trip through seconds.
5. Inputs with no physical solution show an error on the field, and nothing is clamped silently. Examples:
   - T\_s below T\_eq (would need negative τ)
   - r\_peri above r\_apo
   - a solar day equal to the orbital period (use locked rotation mode instead)
   - a derived CMF above 1

## Not adopted as inputs

- **Angular momentum.** Few worldbuilders know these values, so they are shown as derived values only (see Orbiting bodies). Periapsis and apoapsis cover the need for an alternative to eccentricity.
- **Stellar activity outputs** (Rossby number, X-ray and UV luminosity, magnetic field, wind mass loss) are outputs of an activity model, listed under Future extensions.
- **Bolometric magnitude and X/Y/Z composition** are display units for luminosity and metallicity, not separate solving modes (see Stars).
