# Astronomical characteristics

Calendars read the lengths they approximate from the project's [bodies](../../astronomy/README.md). A calendar names up to two of them:

| Field | Meaning |
| --- | --- |
| `body` | A body orbiting a star. Its orbital period is the calendar's **year**, Y. |
| `satellite` | A body orbiting `body`, or, without one, a body orbiting some body that orbits a star. Its synodic period seen from its parent, 1 / \|1 / P<sub>satellite</sub> − 1 / P<sub>parent</sub>\|, is the calendar's **month**, M. |

A calendar names at least one of them, and may name both.

**The day.** A calendar's day is the mean solar day of the world it is kept on: `body`, or for a lunar calendar without one, the satellite's parent. It is rounded to whole nanoseconds, `dayNs`, and MUST be at least one second. A world without a solar day (tidally locked, or whose spin is not given) keeps no calendar: a calendar on it can't be computed. Two calendars on different worlds count different days; on the same world, the same ones.

**Cycles.** From these bodies a calendar follows up to two cycles, each a length in its local days, greater than 1, and an epoch, the local day and fraction of one reference instant. The cycle's instants are epoch + j × length for every integer j. Periods in seconds become local days by dividing by the calendar's day.

- **The year.** Its length is the body's sidereal orbital period. Its epoch is the first instant on or after the orbit's `epoch` at which the body's mean longitude, Ω + ω + M, is 0: with the reference direction at the equinox, the mean March equinox.
- **The month.** Its length is the satellite's synodic period. Its epoch is the first instant on or after the satellite's orbit's `epoch` of mean conjunction: the satellite's mean longitude is 180° from its parent's (the satellite stands between its parent and the star), the mean new moon.
- Mean longitudes are measured in each orbit's own plane, and grow linearly with time, so no orbit needs solving and the result depends only on the given values.

- **Exact decimals.** Lengths, epochs and phases are rounded to exact decimals with 9 fractional digits, and the kernel only sees those. The format stores only integers, so each is held in billionths of a local day: a length as `lengthNano` (365.2422 days is `365242200000`), an epoch as a whole local day `epochDay` plus `epochNano`, 0 ≤ `epochNano` < 10⁹, and a calendar's phase as `phaseNano`. Splitting the epoch keeps every number below 2⁵³. Rounding is done in IEEE double arithmetic, so every client derives the same cycles from the same bodies.
- **Exact arithmetic.** The kernel works on these values scaled by 10⁹ and computes every floor and ceiling in exact 64-bit or wider integers, never in floating point, so all clients agree.
- A world may have several moons, each giving its own month; each calendar names the bodies it follows.
- Changing a body so that a calendar's day changes is a calendar edit for that calendar, whatever its intercalation; so that a calendar's cycles change, for every calendar that follows them in mean intercalation (see Editing a calendar).
- **Tropical year.** A calendar year is usually the tropical year, which axial precession makes slightly shorter than the sidereal period. Precession isn't modelled yet, so the year is the sidereal period: give the orbit the tropical year as its period to follow it.
