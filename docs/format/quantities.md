# Quantities

Bodies ([data model](./data-model/bodies.md)) store physical values that span many orders of magnitude, while canonical form allows only integers. They are exact decimals:

- A **Decimal** is `{ "m": <int>, "e": <int> }`, the number m × 10^e. A **Quantity** adds a `unit`: `{ "m": 1989, "e": 27, "unit": "kg" }`.
- The digits are kept as the user typed them: `1.50 au` is `{ m: 150, e: −2, unit: "au" }`, and reads back as `1.50`. Writers MUST NOT normalize them.
- A quantity's mantissa is a positive safe integer (1 to 2⁵³ − 1) and its exponent is from −60 to 60. The one exception is a temperature in `celsius`, whose mantissa may be zero or negative; readers ignore a temperature at or below absolute zero. A decimal's mantissa may be zero or negative, and its exponent is from −30 to 30.
- The unit fixes the dimension, and the schema allows only the units of the field's dimension. Readers convert to SI with these factors, which are definitions of the format:

| Dimension | Unit | SI factor |
| --- | --- | --- |
| Mass | `kg` | 1 kg |
| | `earthMass` | 5.972 17 × 10²⁴ kg |
| | `jupiterMass` | 1.898 12 × 10²⁷ kg |
| | `solarMass` | 1.988 41 × 10³⁰ kg |
| Length | `m` | 1 m |
| | `km` | 1 000 m |
| | `earthRadius` | 6 371 000 m (the mean radius) |
| | `jupiterRadius` | 71 492 000 m |
| | `solarRadius` | 695 700 000 m |
| | `au` | 149 597 870 700 m |
| Time | `ms` | 0.001 s |
| | `s` | 1 s |
| | `h` | 3 600 s |
| | `earthDay` | 86 400 s |
| | `julianYear` | 31 557 600 s |
| | `megayear` | 10⁶ `julianYear` |
| | `gigayear` | 10⁹ `julianYear` |
| Luminosity | `W` | 1 W |
| | `solarLuminosity` | 3.828 × 10²⁶ W |
| | `bolometricMagnitude` | `solarLuminosity` × 10^((4.74 − value) ÷ 2.5) |
| Temperature | `K` | 1 K |
| | `celsius` | 1 K, plus 273.15 K: SI = value + 273.15 |
| Pressure | `Pa` | 1 Pa |
| | `kPa` | 1 000 Pa |
| | `bar` | 100 000 Pa |
| | `atm` | 101 325 Pa |
| Magnetic field | `gauss` | 10⁻⁴ T |
| | `tesla` | 1 T |
| Mass rate | `kgPerS` | 1 kg s⁻¹ |
| | `solarMassPerYear` | `solarMass` ÷ `julianYear` |
| Density | `kgPerM3` | 1 kg m⁻³ |
| | `gPerCm3` | 1 000 kg m⁻³ |
| Acceleration | `mPerS2` | 1 m s⁻² |
| | `standardGravity` | 9.806 65 m s⁻² |
| Speed | `mPerS` | 1 m s⁻¹ |
| | `kmPerS` | 1 000 m s⁻¹ |

The masses are the IAU 2015 nominal GM values divided by G = 6.674 30 × 10⁻¹¹ m³ kg⁻¹ s⁻²; the solar and Jupiter radii and the solar luminosity are IAU 2015 nominal values, and Earth's is its mean radius, as the Astronomy module spec uses. Everything computed from quantities is for display only and is never stored, so clients need not agree on it to the last digit.

## Quantity and Decimal

```json
{ "m": 1989, "e": 27, "unit": "kg" }
{ "m": 167, "e": -4 }
```

Exact decimals m × 10^e, read back as typed. A Quantity has a unit from its dimension's list; a Decimal has none. 
