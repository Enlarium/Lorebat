# Astronomy: unbuilt features

## Calculators

**Gravity at elevation h**, taking an elevation above the radius:

```latex
g(h) = \frac{GM}{(R+h)^2}
```

## Open questions

- **Binary barycenters.** About half of Sun-like stars have a companion. A binary barycenter node with two children would let planets orbit one star (S-type, within roughly a fifth to a half of the separation) or both (P-type, beyond about 2–4 times it; Holman & Wiegert 1999). Circumbinary planets can't be modelled until then.
- **A shared cursor.** A `timeline.setCursor` command, so moving the instant in either view moves the other.
- **Generated events.** Eclipses, conjunctions and equinoxes as recurrences or materialized events in the timeline.
- **Star map.** Background stars as directions in the system's frame.
- **Seen from a place.** The 3D view from a body's surface, and eclipse searches from one place.
- **Stellar activity.** Derive rotation from age (spin-down, roughly P_rot ∝ t^0.5), then Rossby number, X-ray and UV luminosity (saturating near 10⁻³ of bolometric luminosity for fast rotators), magnetic field and wind mass loss, which feed atmospheric loss on close-in planets. They are outputs, not inputs.
- **Seasons by latitude.** Daily insolation by latitude and season from tilt and orbit, for climate maps.
- **Resonant pairs.** How close to a period ratio counts as resonant. Until it is defined, every crossing of orbits is an error, so Neptune and Pluto would be flagged.
- **Precession.** A precession period, so a calendar can follow the tropical year rather than the sidereal one.
