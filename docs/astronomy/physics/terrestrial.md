# Terrestrial bodies

Terrestrial bodies are round and have a solid surface, which brings surface pressure, climate and habitability. Rocky, icy, iron and ocean are derived composition labels, not separate classes.

## Structure

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D |  |
| Radius | D or Δ | Define radius and derive composition, or define composition and derive radius |
| Core mass fraction (CMF) | Δ or D | Iron share of the rock-and-iron part; Earth 0.32 |
| Water mass fraction (W) | D | Ice and liquid water share of total mass; default 0 |
| Composition label | Δ | Iron (CMF > 0.6), rocky, ocean (W > 0 with liquid surface water), icy (W > 0.1 and surface frozen) |
| Moment of inertia factor (k) | Δ\* | 0.4 − 0.24·CMF as a rough default (Earth 0.33) |
| Albedo (A) | D | Bond albedo; Earth 0.30 |

**Radius from composition, dry worlds** (Fortney et al. 2007, valid 0.01–1,000 Earth masses). Earth units, x = log₁₀ M, rock mass fraction rmf = 1 − CMF. Reproduces Earth, Mars and the Moon within about 5%.

```latex
R = \mathrm{rmf}\,(0.0592x^2 + 0.2337x + 0.3102) + (0.0975x^2 + 0.4938x + 0.7932)
```

**CMF from radius.** The formula is linear in rmf, so it inverts directly:

```latex
\mathrm{CMF} = 1 - \frac{R - (0.0975x^2 + 0.4938x + 0.7932)}{0.0592x^2 + 0.2337x + 0.3102}
```

A CMF above 1 means the body is denser than pure iron: flag it as impossible. A CMF below 0 means it needs water or ice: solve for W with the formula below and suggest the icy or ocean label.

**Radius from composition, water-rich worlds** (Fortney et al. 2007, ice–rock mixture; treats the non-water part as silicate). Earth units, x = log₁₀ M.

```latex
R = (0.0912W + 0.1603)x^2 + (0.3330W + 0.7387)x + (0.4639W + 1.1193)
```

This is also linear in W, so W can be solved from a defined radius the same way. Mass and radius alone cannot separate iron, rock and water; when W > 0 the user must define one of CMF or W.

**Mass from radius and composition.** Both Fortney formulas are quadratic in x = log₁₀ M, so a pinned radius with a pinned CMF (or W) solves directly. Take the larger root; the smaller one is unphysical.

```latex
\alpha x^2 + \beta x + \gamma = 0 \qquad x = \frac{-\beta + \sqrt{\beta^2 - 4\alpha\gamma}}{2\alpha} \qquad M = 10^{x}
```

| Coefficient | Dry (rmf = 1 − CMF) | Water-rich |
| --- | --- | --- |
| α | 0.0592·rmf + 0.0975 | 0.0912·W + 0.1603 |
| β | 0.2337·rmf + 0.4938 | 0.3330·W + 0.7387 |
| γ | 0.3102·rmf + 0.7932 − R | 0.4639·W + 1.1193 − R |

CMF paired with ρ, g or v\_esc has no closed form; use the numeric fallback.

## Atmosphere

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Surface pressure (P) | D | 0 for airless bodies; Earth 101,325 Pa |
| Composition | D | Mole fractions summing to 1 |
| Partial pressures | Δ |  |
| Mean molar mass (μ) | Δ |  |
| Surface air density | Δ |  |
| Scale height | Δ |  |
| Exobase temperature | Δ\* | Default 2 × surface temperature; rough |
| Gas retention per gas | Δ | Retained or escaping |

Composition entries, with molar masses in g/mol: N₂ 28.01, O₂ 32.00, Ar 39.95, CO₂ 44.01, H₂O 18.02, CH₄ 16.04, H₂ 2.016, He 4.003, Ne 20.18, SO₂ 64.07, NH₃ 17.03, plus *other* with a user-set molar mass. Lorebat also knows Kr, Xe, CO, O₃, N₂O, H₂S and NO₂, and stores appearance (colours and clouds) beside the composition notes.

**Partial pressure and mean molar mass**, with x\_i the mole fraction of gas i

```latex
P_i = x_i P \qquad \mu = \sum_i x_i\,\mu_i
```

**Surface air density and scale height.** R\_gas = 8.314 J mol⁻¹ K⁻¹; μ in kg/mol; T\_s is surface temperature.

```latex
\rho_{air} = \frac{P\mu}{R_{gas}T_s} \qquad H = \frac{R_{gas}T_s}{\mu g}
```

**Pressure at altitude** (isothermal approximation)

```latex
P(z) = P\,e^{-z/H}
```

**Gas retention.** A gas stays for billions of years when its mean thermal speed at the exobase is below one-sixth of escape velocity. m\_i is the molecule's mass in kg and k = 1.381×10⁻²³ J/K.

```latex
\bar{v}_i = \sqrt{\frac{8kT_{exo}}{\pi m_i}} \qquad \text{retained if } \bar{v}_i < \tfrac{1}{6}v_{esc}
```

## Climate

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Equilibrium temperature | Δ | From Orbiting bodies |
| Greenhouse optical depth (τ) | D or Δ (greenhouse group) | Earth 0.83, Mars 0.13, Venus about 130, airless 0 |
| Greenhouse effect | Δ | Warming above equilibrium, in K |
| Average surface temperature | Δ\* |  |
| Liquid water possible | Δ | Yes or no |
| Ocean coverage | O | Fraction of surface |

**Surface temperature** (gray atmosphere, Eddington approximation)

```latex
T_s = T_{eq}\left(1 + \tfrac{3}{4}\tau\right)^{1/4} \qquad \Delta T_{greenhouse} = T_s - T_{eq}
```

The editor can also run this backwards: if the user pins T\_s, derive τ.

**Alternative greenhouse inputs.** Any one of τ, T\_s, ΔT or the greenhouse factor φ = T\_s/T\_eq fixes the group.

```latex
\tau = \tfrac{4}{3}\left(\phi^4 - 1\right) \qquad \phi = \frac{T_s}{T_{eq}} = \left(1 + \tfrac{3}{4}\tau\right)^{1/4} \qquad T_s = T_{eq} + \Delta T
```

φ below 1 (or ΔT below 0) would need negative τ and is shown as an error.

**Liquid water possible** when surface pressure is above water's triple point (611.7 Pa) and T\_s lies between freezing and the boiling point at that pressure (capped at the critical point, 647 K). ΔH\_vap = 40,660 J/mol.

```latex
T_{boil} = \left(\frac{1}{373.15\,\mathrm{K}} - \frac{R_{gas}\ln(P/101325\,\mathrm{Pa})}{\Delta H_{vap}}\right)^{-1} \qquad 273.15\,\mathrm{K} < T_s < T_{boil}
```

## Interior activity

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Tidal response (k₂/Q) | O | Default 0.003 rocky, 0.015 molten (Io-like), 0.003 icy with ocean |
| Tidal heating power | Δ | Requires a parent and e > 0 |
| Tidal surface heat flux | Δ | Earth's total internal heat flow is about 0.09 W/m² |
| Volcanically active | D | Suggested when tidal flux is high |
| Magnetic field | O |  |

**Tidal heating** of a synchronously rotating satellite (Peale et al. 1979). M is the parent's mass, R the satellite's radius, n = 2π/T\_orb.

```latex
\dot{E}_{tide} = \frac{21}{2}\,\frac{k_2}{Q}\,\frac{G M^2 R^5 n\, e^2}{a^6} \qquad F_{tide} = \frac{\dot{E}_{tide}}{4\pi R^2}
```
