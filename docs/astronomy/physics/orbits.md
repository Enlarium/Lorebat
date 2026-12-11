# Orbiting bodies

Every body except the central one has an orbit. M is the parent's mass, m the body's own mass.

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Parent body | D | Any body except a belt or ring |
| Semi-major axis (a) | D or Δ (orbit shape group) |  |
| Eccentricity (e) | D or Δ (orbit shape group) | 0 ≤ e < 1 |
| Inclination (i) | D | Degrees, from the reference plane (see Conventions) |
| Axial tilt (ε) | D | 0–180°; none for the central body |
| Rotation mode | D | Free, tidally locked, or resonant (p:q, e.g. 3:2) |
| Argument of periapsis (ω) | O | Needed only to place bodies at a date |
| Longitude of ascending node (Ω) | O | Needed only to place bodies at a date |
| Mean anomaly at epoch (M₀) | O | Needed only to place bodies at a date |
| Epoch | O | The instant M₀ holds at (default 0), which is also the spin's |
| Tilt direction, prime meridian | O | Which way the pole leans and how far the body has turned ([orientation](../frames.md#orientation)); 0 when absent |
| Synodic period | Δ | A moon's month, and between two siblings. Calendars take their months from it |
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
| Stellar flux | Δ | Starlight received, also shown relative to Earth's |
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
