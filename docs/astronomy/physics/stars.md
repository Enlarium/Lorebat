# Stars

A star's mass and age determine almost everything else. Formulas below use solar units: M in solar masses (1.989×10³⁰ kg), L in solar luminosities (3.828×10²⁶ W), R in solar radii (6.957×10⁸ m).

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D | 0.08–150 solar masses |
| Age | D (from system) |  |
| Metallicity \[Fe/H\] | O | Default 0 (solar). Informational; not used in the fits below. |
| Luminosity | Δ\* | Main-sequence fit |
| Radius | Δ\* | Main-sequence fit |
| Effective temperature | Δ |  |
| Spectral type | Δ | Letter and subclass, plus luminosity class from life stage |
| Color | Δ | sRGB from blackbody temperature |
| Main-sequence lifetime | Δ |  |
| Life stage | Δ | Main sequence, giant branch, or ended |
| Habitable zone | Δ | Inner and outer edge |
| Frost line | Δ |  |
| Luminosity variability | O | Default from spectral type |
| Activity cycle | O | Period and amplitude; default from spectral type |
| Axial tilt | O | Only matters for display |

Stars do not use core mass fraction, albedo or surface characteristics.

**Display units.** Luminosity can also be shown and entered as absolute bolometric magnitude, and metallicity as mass fractions X, Y and Z. These are unit conversions, not separate solving modes. Z uses the solar value 0.0134; the helium relation is a rough enrichment law.

```latex
M_{bol} = 4.74 - 2.5\log_{10}L \qquad Z \approx 0.0134\times10^{[Fe/H]} \qquad Y \approx 0.248 + 1.5Z \qquad X = 1 - Y - Z
```

**Luminosity** (main-sequence mass–luminosity fit, solar units)

```latex
L \approx \begin{cases} 0.23\,M^{2.3} & M < 0.43 \\ M^{4} & 0.43 \le M < 2 \\ 1.4\,M^{3.5} & 2 \le M < 55 \\ 32000\,M & M \ge 55 \end{cases}
```

**Radius** (main-sequence fit, solar units)

```latex
R \approx \begin{cases} M^{0.8} & M < 1 \\ M^{0.57} & M \ge 1 \end{cases}
```

**Mass from an alternative star input** (main sequence, solar units). Each fit is monotonic, so it inverts. The piecewise fits leave small gaps at the boundaries; pick the branch whose mass range contains the result, or solve numerically.

```latex
M \approx \begin{cases} (L/0.23)^{1/2.3} & L < 0.033 \\ L^{1/4} & 0.033 \le L < 16 \\ (L/1.4)^{1/3.5} & 16 \le L < 1.7\times10^{6} \\ L/32000 & L \ge 1.7\times10^{6} \end{cases} \qquad M \approx \begin{cases} R^{1/0.8} & R < 1 \\ R^{1/0.57} & R \ge 1 \end{cases}
```

From T\_eff, solve T\_eff(M) numerically using the luminosity, radius and temperature formulas. From a spectral type with subclass s (0–9), take the temperature inside the letter's band, then solve as for T\_eff. O stars use 30,000–50,000 K as their band.

```latex
T_{eff} = T_{hot} - \frac{s}{10}\left(T_{hot} - T_{cool}\right)
```

**Effective temperature** (SI), from the Stefan–Boltzmann law

```latex
T_{eff} = \left(\frac{L}{4\pi R^2 \sigma}\right)^{1/4}
```

In solar units, with the Sun at 5772 K:

```latex
T_{eff} \approx 5772\,\mathrm{K} \times L^{1/4} R^{-1/2}
```

**Spectral type.** Pick the letter by temperature, then the subclass, 0 to 9.9 in steps of 0.1, by linear position inside its band (0 at the hot end). Luminosity class is V on the main sequence and III on the giant branch.

| Letter | Temperature (K) |
| --- | --- |
| O | above 30,000 |
| B | 10,000–30,000 |
| A | 7,500–10,000 |
| F | 6,000–7,500 |
| G | 5,200–6,000 |
| K | 3,700–5,200 |
| M | 2,400–3,700 |

Brown dwarfs cooler than 2,400 K keep the types L, T and Y.

**Color.** Integrate Planck's law against the CIE 1931 color-matching functions to get XYZ, convert to linear sRGB, normalize so the largest channel is 1, then gamma-encode. A lookup table every 100 K is accurate enough and cheaper.

```latex
B_\lambda(T) = \frac{2hc^2}{\lambda^5}\,\frac{1}{e^{hc/\lambda k T}-1}
```

**Main-sequence lifetime** (Sun = 10 Gyr)

```latex
t_{MS} \approx 10\,\mathrm{Gyr} \times \frac{M}{L}
```

**Life stage.** Age below t\_MS is main sequence. Age between t\_MS and about 1.15 t\_MS is the giant branch, where the derived radius and luminosity no longer apply and the user should pin them. Beyond that the star has ended. The editor should offer conversion to a remnant: a white dwarf below about 8 solar masses, a neutron star from about 8 to 20, and a black hole above about 20. A white dwarf's mass follows Kalirai et al. 2008 and a neutron star's is 1.4 M☉; a black hole keeps the star's mass, as no simple initial–final relation is given for black holes.

**Brightening over time.** Main-sequence stars brighten as they age. The Sun's luminosity was about 70% of today's when it formed (Gough 1981). With t\_☉ = 4.6 Gyr this becomes:

```latex
L(t) = \frac{L_{now}}{1 + \tfrac{2}{5}\left(1 - t/t_{now}\right)}
```

Applying it to other stars by scaling t\_now to the star's age is an approximation; keep luminosity overridable.

**Habitable zone.** Kopparapu et al. (2014) give the effective flux at each edge as a polynomial in temperature, valid for 2,600–7,200 K. T⋆ = T\_eff − 5780 K.

```latex
S_{eff} = S_{eff\odot} + aT_\star + bT_\star^2 + cT_\star^3 + dT_\star^4 \qquad d_{HZ} = \sqrt{\frac{L}{S_{eff}}}\ \mathrm{AU}
```

| Coefficient | Inner edge (runaway greenhouse) | Outer edge (maximum greenhouse) |
| --- | --- | --- |
| S\_eff☉ | 1.107 | 0.356 |
| a | 1.332×10⁻⁴ | 6.171×10⁻⁵ |
| b | 1.580×10⁻⁸ | 1.698×10⁻⁹ |
| c | −8.308×10⁻¹² | −3.198×10⁻¹² |
| d | −1.931×10⁻¹⁵ | −5.575×10⁻¹⁶ |

Outside 2,600–7,200 K, fall back to the simple version:

```latex
d_{inner} \approx \sqrt{L/1.1}\ \mathrm{AU} \qquad d_{outer} \approx \sqrt{L/0.53}\ \mathrm{AU}
```

**Frost line.** The water-ice line during planet formation, using Hayashi's 2.7 AU for the Sun. It marks where giants and icy bodies formed, not a boundary that exists today.

```latex
d_{frost} \approx 2.7\,\mathrm{AU} \times \sqrt{L}
```

**Default variability by spectral type**

| Type | Default behavior |
| --- | --- |
| O, B | Strong winds; slow pulsations possible |
| A, F | Low activity; some pulsate |
| G, K | Activity cycle of about 7–15 years; luminosity varies about 0.1% |
| M | Frequent flares; young M dwarfs flare strongly for over 1 Gyr |
