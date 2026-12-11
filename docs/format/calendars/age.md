# Age

Ages are computed in the calendar the view displays, so they count that calendar's years: 10,000 days after a birth is age 27 in the Gregorian reference calendar and 28 in the lunar Crescent calendar (see [Worked examples](./examples.md)). A day that doesn't exist in a later year (a leap day, say) falls on the last real day before it. `shift(n, year)` is the year shift defined under [Time differences](../../requirements/time-differences.md).

- **Age.** The age on day *r* of someone born on day *b* is the largest *a* ≥ 0 with `shift(a, year)(b)` ≤ *r*. Before *b* there is no age.
- The birth day is the birth event's `start`.
- If it is bounded, the age is a range. The low end comes from the latest possible birth, high(`start`), and the high end from the earliest, low(`start`). It shows as one number when both ends agree, such as “23”, or as “23–24”.
- An indeterminate or unknown birth gives no age.
