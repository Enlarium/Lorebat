# Belts and rings

A belt or ring is a population of small bodies stored as one entry. Rings orbit inside the parent's Roche limit; belts orbit outside it.

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Parent | D |  |
| Kind | D | Ring or belt |
| Inner radius, outer radius | D |  |
| Total mass | D |  |
| Composition | D | Ice, rock, carbonaceous, metal, mixed; sets particle density |
| Thickness | O |  |
| Inclination | D | Rings default to the parent's equator |
| Named members | O | Links to minor bodies in the belt |
| Surface density | Δ |  |
| Orbital period at each edge | Δ | Same formula as Orbiting bodies |
| Resonance gaps | Δ | From massive siblings |
| Roche check | Δ | Inside or outside the parent's Roche limit for this composition |

**Surface density**

```latex
\Sigma = \frac{M_{belt}}{\pi\left(r_{out}^2 - r_{in}^2\right)}
```

**Resonance gap locations.** For a massive sibling at distance a\_s, a p:q resonance (p orbits of the belt material per q orbits of the sibling) falls at the distance below. Jupiter's 3:1 resonance gives the Kirkwood gap at 2.5 AU. Check p:q = 2:1, 3:1, 5:2 and 7:3 inside the sibling's orbit. Outside it, q is larger than p: Neptune's Plutinos sit at p = 2, q = 3, which gives 39.4 AU.

```latex
a_{res} = a_s\left(\frac{q}{p}\right)^{2/3}
```
