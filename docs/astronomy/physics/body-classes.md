# Body classes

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

## Components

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
