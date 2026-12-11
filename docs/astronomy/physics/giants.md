# Giants

Giants have no solid surface. Radius, gravity, escape velocity and temperature are all measured at the 1-bar pressure level.

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D |  |
| Subtype | D | Gas giant (about 0.1–13 Jupiter masses), ice giant (about 10–50 Earth masses), brown dwarf (13–80 Jupiter masses) |
| Rotation period | D |  |
| Radius | Δ\* | Mass–radius fit; inflated if close to the star |
| Moment of inertia factor (k) | Δ\* | Default 0.25 gas giant, 0.23 ice giant |
| Internal heat | Δ\* | From mass and age; defined for ice giants |
| Effective temperature | Δ | Starlight plus internal heat |
| Flattening | Δ | From rotation |
| Atmospheric composition | O | Default H₂ 86%, He 13.6%, trace CH₄, NH₃, H₂O |
| Bands, storms | O | Descriptive |
| Magnetic field | O |  |
| Core mass | O | Poorly known even for Jupiter; never derived |
| Rings | O | See Belts and rings |

Giants have no surface pressure, surface temperature or habitability; those apply to their moons. Brown dwarfs also get the Luminous component, using the internal-heat formula below for luminosity.

**Radius.** Power laws with exponents from Chen & Kipping (2017), anchored to Neptune (17.1 Earth masses, 3.88 Earth radii) and Jupiter (317.8 Earth masses, 11.21 Earth radii). Where the two curves meet, take the smaller value.

```latex
R \approx \begin{cases} 3.88\,R_\oplus\left(\dfrac{M}{17.1\,M_\oplus}\right)^{0.59} & \text{ice giants and light gas giants} \\[2ex] 1.0\,R_J\left(\dfrac{M}{M_J}\right)^{-0.04} & M \gtrsim 0.4\,M_J \end{cases}
```

Giants with an equilibrium temperature above about 1,000 K (hot Jupiters) can be inflated to as much as 2 Jupiter radii; let the user pin the radius. Young giants and brown dwarfs are larger and shrink as they cool.

**Internal heat** for gas giants and brown dwarfs (Burrows & Liebert 1993 scaling, anchored to Jupiter's internal output of about 3.3×10¹⁷ W at 4.6 Gyr). Rough; keep it overridable. Ice giants vary too much (Uranus emits almost nothing, Neptune a lot), so their internal heat is defined.

```latex
L_{int} \approx 3.3\times10^{17}\,\mathrm{W}\left(\frac{t}{4.6\,\mathrm{Gyr}}\right)^{-1.3}\left(\frac{M}{M_J}\right)^{2.64}
```

**Effective temperature**, combining starlight (T\_eq from Orbiting bodies) with internal heat

```latex
T_{int} = \left(\frac{L_{int}}{4\pi R^2\sigma}\right)^{1/4} \qquad T_{eff} = \left(T_{eq}^4 + T_{int}^4\right)^{1/4}
```

**Flattening** (Darwin–Radau), with ω = 2π/P\_rot. It reproduces Jupiter (0.065) and Earth (0.0034) closely, and applies to any round body.

```latex
q = \frac{\omega^2 R^3}{GM} \qquad f \approx \frac{\tfrac{5}{2}q}{1 + \tfrac{25}{4}\left(1 - \tfrac{3}{2}k\right)^2}
```

Equatorial and polar radius follow from the mean radius: R\_eq ≈ R(1 + f/3), R\_pol ≈ R(1 − 2f/3).
