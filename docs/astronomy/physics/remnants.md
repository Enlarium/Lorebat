# Stellar remnants

Remnants have no fusion, so brightness comes from cooling (white dwarfs) or accretion (black holes, optionally neutron stars). c = 2.998×10⁸ m/s.

## White dwarf

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D | 0.17–1.44 solar masses; typical 0.6 |
| Cooling age | D | Time since the star ended; defaults to system age minus progenitor lifetime |
| Radius | Δ\* | About Earth-sized; smaller when heavier |
| Luminosity | Δ\* | From cooling |
| Effective temperature, color, spectral type | Δ | Same formulas as stars; type letter is D |
| Habitable zone, flux | Δ | Same formulas as stars; the zone moves inward as it cools |

**Radius** (Nauenberg 1972), with M\_Ch = 1.44 solar masses

```latex
R \approx 0.0126\,R_\odot\left[\left(\frac{M}{M_{Ch}}\right)^{-2/3} - \left(\frac{M}{M_{Ch}}\right)^{2/3}\right]^{1/2}
```

**Luminosity** (Mestel cooling, carbon–oxygen core, solar units, t in years)

```latex
L \approx \left(\frac{8.8\times10^{6}\,M^{5/7}}{t_{cool}}\right)^{7/5}
```

## Neutron star

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D | About 1.1–2.3 solar masses |
| Radius | Δ\* | Default 12 km; real range about 10–13 km |
| Rotation period | D | Milliseconds to seconds |
| Magnetic field | O | Tesla; typical 10⁸, magnetars 10¹¹ |
| Pulsar | O | Trait; beams sweep the system each rotation |
| Luminosity | O | Thermal emission is negligible for heating planets; use for accretion or pulsar wind |

## Black hole

| Characteristic | Provenance | Notes |
| --- | --- | --- |
| Mass | D | Above about 3 solar masses for stellar black holes |
| Spin (a\*) | O | 0 to just under 1 |
| Event horizon radius | Δ | Replaces radius; no surface, density or surface gravity |
| Photon sphere, innermost stable orbit | Δ | Satellites must orbit outside the innermost stable orbit |
| Accretion disk | O | Accretion rate and efficiency; provides luminosity |

**Event horizon.** With no spin this is the Schwarzschild radius r\_s.

```latex
r_s = \frac{2GM}{c^2} \qquad r_+ = \frac{GM}{c^2}\left(1 + \sqrt{1 - a_*^2}\right)
```

**Photon sphere and innermost stable circular orbit** (no spin; spin moves the prograde orbit inward to as little as r\_s/2)

```latex
r_{ph} = 1.5\,r_s \qquad r_{ISCO} = 3\,r_s
```

**Accretion luminosity**, with Ṁ the accretion rate in kg/s and efficiency η about 0.06 (no spin) to 0.42 (maximum spin)

```latex
L_{acc} = \eta\,\dot{M}c^2
```
