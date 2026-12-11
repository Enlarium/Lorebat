# Worked examples

These values were computed by a reference implementation of this document, and its Gregorian conversion and weekdays were checked against an independent date library over 20,000 random days. They seed the calendar kernel's golden-vector suite. Months, bodies and calendars are written by name throughout; their ids are arbitrary UUIDs. All test calendars share one timeline, whose span is −62135596800 to 253402300799 s (the Gregorian reference calendar's years 1 to 9999), and its bodies: the Sun; Earth, with a solar day of exactly 24 hours, so every test calendar counts days of 86 400 s, all with `epoch` 0 unless stated; Earth also has an orbital period of 365.2422 days, its mean longitude 0 at day 11036.3160 (the mean March equinox of 2000 Mar 20); and the Moon, whose synodic period is 29.530589 days, a mean new moon at day 10962.7597 (2000 Jan 6). The year follows Earth, the month the Moon. The orbits' exact given values are in `packages/engine/test/golden/calendar/timeline.json`. Days in the vectors below count standard days of 86 400 s from t = 0: day n starts at t = n × 86 400, which for a calendar with `epoch` 0 is its local day n. A snapped `epoch` is given as the day it starts.

**Gregorian reference calendar.** `epochYear` 1970, `epoch` 0 and `epochWeekday` 3 (Thursday, with weeks starting Monday), range 1 to 9999, and the leap rules under Year structure. Solar kind, rules intercalation, era numbering with BC and AD. Its local days are Unix days.

| Input | Result | Days |
| --- | --- | --- |
| Day 0 | 1970 Jan 1, Thursday | 0 |
| Day −719162 | 1 Jan 1, Monday (start of the span) | −719162 |
| 2000 Feb 29 | Tuesday | 11016 |
| Age, born 2000 Feb 29, on 2001 Feb 27 / 2001 Feb 28 / 2004 Feb 28 / 2004 Feb 29 | 0 / 1 / 3 / 4 |  |
| Age, born day 0, on day 10000 (1997 May 19) | 27 |  |

**Named eras on the Gregorian reference calendar.** `eras` numbering with three boundaries, each pointing to an event with an exact start: Shōwa (1926 Dec 25), Heisei (1989 Jan 8) and Reiwa (2019 May 1), all with `firstYear` 1 and no `before`.

| Day | Shown as | Day number |
| --- | --- | --- |
| 1926 Dec 24 | 1926 Dec 24 (before the first era: astronomical) | −15714 |
| 1926 Dec 25 | Shōwa 1 Dec 25 | −15713 |
| 1989 Jan 7 | Shōwa 64 Jan 7 | 6946 |
| 1989 Jan 8 | Heisei 1 Jan 8 | 6947 |
| 2019 Apr 30 | Heisei 31 Apr 30 | 18016 |
| 2019 May 1 | Reiwa 1 May 1 | 18017 |
| Input Heisei 31 May 1 | Invalid; offered as Reiwa 1 May 1 | 18017 |

**Reckoning test calendar.** Exercises intercalary months and a 6-day week. `epochYear` 0, `epoch` 0, `epochWeekday` 0, range −500 to 500. Months in order:

- Yule (intercalary, 2 days, `attach: next`)
- Frostmonth, Thawmonth, Seedmonth, Bloommonth, Greenmonth, Sunmonth (30 days each)
- Midsummer (intercalary, 0 days)
- Haymonth, Harvestmonth, Fallmonth, Mistmonth, Snowmonth, Darkmonth (30 days each)
- Midwinter (intercalary, 3 days)

Weekdays: Moonday, Tirsday, Wedday, Thorday, Freyday, Sunday. Leap rules on Midsummer: every 4 +1, every 100 −1, both offset 0. Years 0 and 100 have 365 days; years 4 and −4 have 366.

| Input | Result | Days |
| --- | --- | --- |
| 0 Yule 1 | Moonday | 0 |
| −1 Midwinter 3 | Sunday (weeks run through intercalary days) | −1 |
| 4 Midsummer 1 | Freyday | 1642 |
| Day 500000 | after Reckoning (1368 Darkmonth 20 lies outside the range) | 500000 |

**Crescent test calendar.** Lunar kind, mean intercalation, following Moon, `align: manual`, `phaseNano` 0. `epochYear` 1, `epoch` 0, `epochWeekday` 3 with the Gregorian weekdays, astronomical numbering, range 1 to 1000. Twelve months: Wolf, Snow, Worm, Pink, Flower, Strawberry, Buck, Sturgeon, Corn, Hunter, Beaver, Cold.

| Input | Result | Days |
| --- | --- | --- |
| Day 0 | 1 Wolf 1, Thursday | 0 |
| Year 1 | Months of 29 and 30 days alternating, 354 days |  |
| Day 354 | 2 Wolf 1, Monday | 354 |
| Years 1 to 30 | 355 days in years 3, 6, 9, 11, 14, 17, 20, 22, 25, 28 and 30; year 31 starts on day 10631 | 10631 |
| Age, born day 0, on day 10000 (29 Worm 20) | 28 |  |
| Same calendar with `align: cycles`, asked to start on day 0 | `epoch` snaps to the start of 1970 Jan 7, the day of the first mean new moon (6.911181), so φ = 0.911181; year 2 starts 1970 Dec 28, and lunation 693 starts 2026 Jan 18 | 6; 361; 20471 |

**Tide test calendar.** Lunisolar kind, mean intercalation, following Sun and Moon, `yearStart: onOrAfter`, `align: manual`, `phaseNano` 0. `epochYear` 1, `epoch` 0, `epochWeekday` 3 with the Gregorian weekdays, range 1 to 1000. Months in order: Aster, Briar, Cinder, Dew, Elm, Fern, Fern II (leap), Gale, Hazel, Iris, Juniper, Kestrel, Larch.

| Input | Result | Days |
| --- | --- | --- |
| Years 1 to 19 | 13 months in years 1, 3, 6, 9, 11, 14 and 17 |  |
| Start of year 2 | 2 Aster 1, 18 days after the mean solar start, 365.2422 | 383 |
| Same calendar with `yearStart: nearest` | 13 months in years 2, 5, 7, 10, 13, 15 and 18; year 2 starts 11 days before its mean solar start | 354 |
| Same calendar with `yearStart: onOrBefore` | 13 months in years 3, 6, 9, 11, 14 and 17 of years 1 to 19; year 3 starts on day 708 | 708 |
| Same calendar with `align: cycles`, asked to start on day 0 | `epoch` snaps to the start of 1970 Apr 6, the first new-moon day with a mean equinox in the month before it (1970 Mar 21), so φ = 0.502948 and δ = −16.452948; 13 months in years 2, 5, 7, 10, 13, 16 and 18; year 2 starts 1971 Mar 26 | 95; 449 |

**Even test calendar.** Solar kind, mean intercalation, following Sun, `align: manual`, `phaseNano` 0. `epochYear` 1, `epoch` 0, `epochWeekday` 3 with the Gregorian weekdays, astronomical numbering, range 1 to 1000. Months One to Twelve of 30 days each, then Epagomenal (intercalary, base 5 days), which is the `leapMonth`.

| Input | Result | Days |
| --- | --- | --- |
| Years 1 to 20 | 366 days in years 5, 9, 13 and 17 |  |
| 4 Epagomenal 5 | Last day of year 4 | 1459 |
| 5 Epagomenal 6 | Leap day, last day of year 5 | 1825 |
| Years 1 to 400 | 96 leap years; year 401 starts on day 146096 | 146096 |
| Same calendar with `align: cycles`, asked to start on day 0 | `epoch` snaps to the start of 1970 Mar 21, the first mean equinox day (79.05), so φ = 0.05; year 4 has 366 days, and year 57 starts 2026 Mar 20 | 79; 20532 |

The vectors for [time differences](../../requirements/time-differences.md) and [relative differences](./age.md) over these calendars are with their requirements.
