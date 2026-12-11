# Conventions and constants

## Provenance levels

| Level | Code | Meaning |
| --- | --- | --- |
| Defined | D | Entered by the user. Has a sensible default from a template (Sun, Earth, Jupiter, Moon). |
| Derived | Δ | Computed from other values. Read-only. |
| Derived, overridable | Δ\* | Computed by default. The user can pin a value; the UI flags pinned values that differ from the computed value by more than about 25%. |
| Optional | O | May be left empty. Calculations that need it fall back to a default or are skipped. |

Fields inside a solving group can switch between defined and derived depending on which ones the user pins; see Solving model.

## Units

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

## Conventions

- **Rotation direction.** Axial tilt runs 0–180° (IAU style). Tilt above 90° means retrograde rotation; Venus is 177°. Rotation period is always positive.
- **Apsides.** Stored as periapsis and apoapsis. Display names follow the parent: perihelion/aphelion (the Sun), periastron/apastron (other stars), perigee/apogee (Earth), perijove/apojove (Jupiter), otherwise periapsis/apoapsis.
- **Reference planes.** Moons measure inclination from the parent's equator. Planets measure it from a system reference plane, by default the central body's equator.
- **Age.** Stored once on the system and inherited by every body.
- **Formulas.** Formulas marked "Earth units" or "solar units" take inputs divided by the Earth or solar value and return results in the same units. All other formulas use SI.

## Constants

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
| Jupiter radius as an entry unit (equatorial, [Quantities](../../format/quantities.md)) | 7.1492×10⁷ m |
| Earth mass, mean radius | 5.972×10²⁴ kg, 6.371×10⁶ m |
