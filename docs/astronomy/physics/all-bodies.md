# All bodies

Every body except a belt or ring has these characteristics. G = 6.674×10⁻¹¹ m³ kg⁻¹ s⁻².

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Name | D | Text |
| Class | D | Star, stellar remnant, giant, terrestrial, minor body, belt / ring |
| Mass (M) | D | Positive |
| Radius (R) | Δ\* or D | Derived from mass for stars, remnants and giants. Defined for terrestrials and minor bodies (see those sections). |
| Rotation period | D | Sidereal rotation period, positive. Derived when the rotation mode is locked or resonant (see Orbiting bodies). |
| Density (ρ) | Δ | Mean density |
| Surface gravity (g) | Δ | At the surface, or the 1-bar level for giants |
| Escape velocity | Δ | From the surface |
| Rotational velocity at equator | Δ | Useful for flattening and launch sites |
| Formation origin | O | Native, captured, impact-formed, accreted, artificial |
| Composition notes | O | Free text |

**Density**

```latex
\rho = \frac{3M}{4\pi R^3}
```

**Surface gravity**

```latex
g = \frac{GM}{R^2}
```

**Escape velocity**

```latex
v_{esc} = \sqrt{\frac{2GM}{R}}
```

**Equatorial rotational velocity**, with P\_rot the rotation period

```latex
v_{eq} = \frac{2\pi R}{P_{rot}}
```

**Alternative bulk inputs.** Any two of M, R, ρ, g and v\_esc fix the body. Solve for R first, then M = gR²/G (or M = ρ · 4πR³/3 when g isn't known).

| Pinned pair | Radius |
| --- | --- |
| M, ρ | R = (3M / 4πρ)^⅓ |
| M, g | R = √(GM / g) |
| M, v\_esc | R = 2GM / v\_esc² |
| ρ, g | R = 3g / (4πGρ) |
| g, v\_esc | R = v\_esc² / (2g) |
| ρ, v\_esc | R = v\_esc · √(3 / 8πGρ) |
