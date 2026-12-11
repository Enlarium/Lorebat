# Minor bodies

Minor bodies are held together by material strength, so they are not round. Their mass is often unknown, so the user may give size and density instead.

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Subtype | D | Asteroid, comet, small moon |
| Semi-axes a ≥ b ≥ c | D | Three half-lengths of the body |
| Density | D or Δ | Defaults by type below |
| Mass | D or Δ | Define either mass or density; the other is derived |
| Mean radius | Δ |  |
| Surface gravity, escape velocity | Δ | Approximate; real values vary across the surface |
| Spin limit | Δ | Fastest rotation a rubble pile survives |
| Comet activity distance | Δ | Comets only |
| Belt or family membership | O |  |

**Default densities**

| Type | Density (kg/m³) |
| --- | --- |
| Comet nucleus | 500 |
| Carbonaceous (C-type) | 1,200 |
| Stony (S-type) | 2,700 |
| Metallic (M-type) | 4,000 |

**Volume, mean radius and mass**

```latex
V = \tfrac{4}{3}\pi abc \qquad R_{mean} = (abc)^{1/3} \qquad M = \rho V
```

Surface gravity and escape velocity use the All bodies formulas with R\_mean.

**Spin limit.** Rubble-pile bodies larger than a few hundred meters fly apart if they spin faster than this; about 2.3 hours at 2,000 kg/m³. Warn when the rotation period is shorter.

```latex
P_{min} = \sqrt{\frac{3\pi}{G\rho}}
```

**Comet activity distance.** Water ice starts to sublimate within about 3 AU of a Sun-like star; scale by luminosity. Comets inside this distance get a coma and tail.

```latex
d_{active} \approx 3\,\mathrm{AU}\times\sqrt{L}
```

**Suggest Terrestrial** when the mean radius is above about 200 km for icy bodies or 300 km for rocky ones. Bodies around that size pull themselves round.
