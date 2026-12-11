# Validation

Validation has three tiers. Errors mark setups where the single-center model breaks. Warnings flag unstable or implausible ones. Hints only suggest. None blocks a save, and none is stored: these are not the project's [warning entities](../../requirements/checks.md). Bodies with Formation Origin set to *artificial*, or with a "handwave" flag, show errors only.

Mass ratios are not limited directly. Stability depends on mass and distance together, which the Hill and barycenter checks capture. Real systems already exceed simple ratio limits: Charon is 12% of Pluto's mass and the Moon is 1.2% of Earth's.

## Errors

| Check | Condition |
| --- | --- |
| Satellite heavier than parent | m ≥ M |
| Periapsis inside the parent | a(1 − e) ≤ R\_parent (for giants, add a margin for the atmosphere; for black holes, use r\_ISCO) |
| Outside the parent's Hill sphere | a(1 + e) > r\_H of the parent (it would orbit the grandparent instead) |
| Sibling orbits cross | apoapsis of the inner body ≥ periapsis of the outer body. Lorebat reports every crossing, [resonant or not](../../requirements/astronomy.md) |
| Impossible composition | Derived CMF > 1, or W outside 0–1 |
| Mole fractions don't add up | Sum differs from 1 by more than 0.001 |

## Warnings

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

## Plausibility hints

| Hint | Condition |
| --- | --- |
| Moon system unusually heavy for a native origin | Total mass of a giant's native moons above about 10⁻⁴ of the giant's mass (Canup & Ward 2006); suggest impact or capture |
| Looks captured | A moon marked native is retrograde, inclined more than about 30°, or has e > 0.3 |
| Would likely have become a giant | Terrestrial body above about 10 Earth masses near or beyond the frost line |
| Hot giant | Giant with T\_eq above about 1,000 K; suggest an inflated radius |
| Icy world too close in | Icy label with T\_s above 273 K and no atmosphere |
| Habitable zone mismatch | Habitable is set, but Liquid water possible is false |
| Star has ended | System age exceeds the star's lifetime; offer conversion to a remnant |
