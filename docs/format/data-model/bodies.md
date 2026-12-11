# Body

Named entity. An astronomical body, following the [Astronomy module spec](../../astronomy/physics/README.md). Each system is a tree of bodies around one **central body**, whose `parent` is null. A body stores what the user pinned and the template's defaults; everything else (periods, distances, day lengths, temperatures) is derived for display ([Astronomy](../../astronomy/solving.md)). A body's satellites are derived from the `parent` of the others, never stored.

| Field | Type | Notes |
| --- | --- | --- |
| `class` | `star` \| `remnant` \| `giant` \| `terrestrial` \| `minor` \| `belt` | Decides which of the fields below the body may have; the schema allows only its class's. |
| `subtype` | string? | Remnant: `whiteDwarf`, `neutronStar`, `blackHole`. Giant: `gasGiant`, `iceGiant`, `brownDwarf`. Minor: `asteroid`, `comet`, `smallMoon`. Belt: `belt`, `ring`. |
| `parent` | uuid \| null | Null for a central body, which has no `orbit` and may not be a belt. |
| `origin` | `native` \| `captured` \| `impact` \| `accreted` \| `artificial`? | Formation origin. Absent: native. |
| `handwave` | bool? | Physical warnings and hints are not shown for it; errors are. |
| `age` | Quantity? | Central body only: the system's age, a time. |
| `bulk` | Group? | `mass`, `radius`, `luminosity`, `temperature`, `spectralType`, `density`, `gravity`, `escapeVelocity`, `coreMassFraction`, `waterFraction`, as the class has them. |
| `orbit` | Group? | Required unless central: `semiMajorAxis`, `period`, `eccentricity`, `periapsis`, `apoapsis` (any valid pair), then `inclination`, `ascendingNode`, `periapsisArgument`, `meanAnomaly` (degrees) and `epoch`, the instant they hold at (default 0), which is also the spin's. Inclination is from the parent's equator. |
| `spin` | Group? | `mode` (`free`, `locked` or `resonant` with a `resonance` `{ p, q }`), `period` (sidereal) or `solarDay`, `slowBranch`, `axialTilt` (degrees; above 90° is retrograde), `tiltDirection` and `primeMeridian` (degrees, 0 when absent). The central body's equator is the reference plane, so its `axialTilt` and `tiltDirection` are ignored. |
| `climate` | Group? | Terrestrial: `opticalDepth`, `surfaceTemperature`, `warming` (ΔT) and `greenhouseFactor`. |
| `atmosphere` | Atmosphere? | |
| `albedo`, `oceanCoverage`, `inertiaFactor`, `tidalResponse` | Decimal? | Bond albedo, ocean share, k = I / m r², k₂/Q. |
| `magneticField`, `internalHeat`, `coreMass` | Quantity? | |
| `metallicity`, `variability`, `activityCycle` | Decimal? / object? | Stars: [Fe/H] in dex, brightness variation, and an activity cycle's `period` and `amplitude`. |
| `coolingAge`, `blackHoleSpin`, `accretion` | | Remnants: a white dwarf's cooling age; a black hole's spin a\* and accretion `rate` and `efficiency`. |
| `material`, `axes`, `member` | | Minor bodies: `comet`, `carbonaceous`, `stony` or `metallic`; the semi-axes `{ a, b, c }`; the belt it belongs to. |
| `belt` | Belt? | Belts: `innerRadius`, `outerRadius`, `mass`, `composition` (`ice`, `rock`, `carbonaceous`, `metal`, `mixed`), `thickness`, `inclination`. |
| `traits` | object? | User-set traits, each a boolean: `habitable`, `volcanic`, `pulsar`, `flareStar`, `differentiated`, as the class allows. |
| `appearance`, `notes`, `features` | string? | Words. |

A **Group** holds Quantities and Decimals by field, and `pinned`, the fields the user gave, oldest first; any other field it holds is a default. The fields in `pinned` and the defaults together form at most one of the group's valid input sets ([Solving model](../../astronomy/physics/solving-model.md)); a client that finds more drops defaults first, then the oldest pins.

An **Atmosphere** has a `pressure` (the surface pressure) and optionally `gases`: a list of `{ gas, fraction, molarMass? }`, where `fraction` is the share by volume (0 to 1) and `gas` is one of `N2`, `O2`, `Ar`, `CO2`, `H2O`, `CH4`, `H2`, `He`, `Ne`, `Kr`, `Xe`, `CO`, `SO2`, `NH3`, `O3`, `N2O`, `H2S` and `NO2`, or any other name with its `molarMass` (g/mol).

The parent graph has no loops (`body.cycle`). A project may hold several systems, one per central body; the astronomy view shows one at a time.
