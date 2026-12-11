# Dates

## Year numbering

Every stored year is astronomical: `epochYear`, `minYear`, `maxYear`, leap-rule offsets and the year of a date. `yearNumbering` changes only how years are shown and typed.

| `yearNumbering.kind` | Fields | Year 2026 | Year 1 | Year 0 | Year −4 |
| --- | --- | --- | --- | --- | --- |
| `astronomical` | None | 2026 | 1 | 0 | −4 |
| `era` | `before`, `after`: era names, such as BC and AD | 2026 AD | 1 AD | 1 BC | 5 BC |
| `eras` | `boundaries`, and optionally `before` | Depends on the day |  |  |  |

- **Two eras.** In `era` numbering, year y ≥ 1 shows as y in the `after` era, and y ≤ 0 as 1 − y in the `before` era. No year shows as 0. Year n of the `after` era is y = n, and year n of the `before` era is y = 1 − n, for n ≥ 1. Year 0 in either era is invalid, and input MUST reject it.
- **Named eras.** In `eras` numbering, each boundary has a `name`, an `event` whose exact start day s begins the era, and a `firstYear` (default 1). A day d belongs to the boundary with the latest s on or before it; ties go to the later entry, and the list need not be in order. Its year number is Y(d) − Y(s) + `firstYear`, so an era that begins partway through a year shares that year with the era before it.
- **Before the first era.** Days before the earliest boundary s₀ show in the `before` era, counting down: Y(s₀) − Y(d) + 1. Without `before`, they show astronomical years.
- **Unresolved boundaries.** A boundary whose event is missing ([`reference.broken`](../../requirements/checks.md#referencebroken)) or has no exact start ([`calendar.eraUnresolved`](../../requirements/checks.md#calendareraunresolved)) is ignored. Moving the event moves the boundary; no stored day changes. Deleting the event, after confirmation, removes the boundaries that name it, as deleting an event clears the relationship bounds that name it.
- **Input with named eras.** Era, year n, month and day give y = Y(s) + n − `firstYear`. The date is valid only if its day lies in that era. Input MUST reject it otherwise, or offer the same day labelled with its correct era.
- **Arithmetic never sees eras.** `shift(1, year)` from 1 BC Mar 1 gives 1 AD Mar 1, and leap rules match astronomical years, so the Gregorian 5 BC is a leap year.
- Where the era name stands, before or after the number, is a UI string, which a client MAY localise.

## Year structure

A calendar's structure gives `length(m, y)`, the days of month m in year y, and `yearStart(y)`, the first day of year y. Its intercalation decides how.

- **Year length.** `yearLength(y)` is the sum of `length(m, y)` over all months, intercalary ones included, and equals `yearStart(y + 1) − yearStart(y)`.
- **Month order.** Months follow their order in `months` in every year. A month of length 0 in some year contributes no days to that year, but keeps its place.
- **Proleptic.** The same structure applies to every year, inside the range and outside it. There are no historical switchovers.

**Rules intercalation.** A leap rule matches year y when `(y − offset) mod every = 0`. The offset counts from year 0, not from `epochYear`, and the floored `mod` makes negative years follow the same cycle.

- **Month length.** `length(m, y)` is month m's base `length` plus the `days` of every rule that matches y and targets m. Rules add up, so nested cycles such as Gregorian 4 / 100 / 400 need no special cases.
- **Year starts.** `yearStart(epochYear) = epochDay`, and `yearStart(y + 1) = yearStart(y) + yearLength(y)` in both directions.
- **Any kind.** A lunar calendar uses rules for a tabular cycle, such as 12 months alternating 30 and 29 days with one rule per leap year adding a day to the last month. A fixed lunisolar calendar gives its leap month base length 0 and a rule that adds a month's days. Any fixed cyclic placement works the same way: several leap months, each with base length 0 and its own rules, let the extra month fall in different places in different years of the cycle.
- **Drift.** A client SHOULD show how far its mean year, and its mean month for lunar kinds, differ from the lengths of its bodies' year and month. Its mean year is the sum of base lengths plus `days / every` summed over its rules.

The Gregorian calendar, with `"Feb"` of base length 28:

| every | offset | month | days |
| --- | --- | --- | --- |
| 4 | 0 | Feb | +1 |
| 100 | 0 | Feb | −1 |
| 400 | 0 | Feb | +1 |

In that calendar, year 2000 has a 29-day February (all three rules match), 1900 has 28 (the first two match), and year −4 has 29 (5 BC, since `−4 mod 4 = 0`). Its mean year is 365.2425 days; against a year of 365.2422 days it drifts 1 day in about 3,333 years.

**Mean intercalation.** With Y and M the lengths of the solar and lunar cycles, φ the phase and δ the solar offset (see Alignment below), e the `epochYear` and N the number of months, all in exact arithmetic:

| `kind` | Year starts | Month lengths |
| --- | --- | --- |
| `solar` | `yearStart(y) = epochDay + ⌊(y − e) × Y + φ⌋` | Base lengths; `leapMonth` also takes the rest of the year, `yearLength(y) − Σ base` |
| `lunar` | Year y starts at lunation (y − e) × N | One lunation each |
| `lunisolar` | Year y starts at lunation `K(y) = r(((y − e) × Y + δ) / M)`, where r is ⌈⌉ for `onOrAfter`, ⌊x + ½⌋ for `nearest` and ⌊⌋ for `onOrBefore` | One lunation each present month; the leap month is present when `K(y + 1) − K(y)` is R̄ + 1 |

Lunation k, counted from `epochYear`'s first month, starts on `epochDay + ⌊k × M + φ⌋`. Because 0 ≤ φ < 1, and K(`epochYear`) = 0, every kind gives `yearStart(epochYear) = epochDay`.

**Alignment.** With `align: cycles`, the default, φ and δ come from the cycle epochs, so every calendar following a cycle agrees on where its instants fall.

- The governing cycle is the month for lunar and lunisolar calendars and the year for solar calendars. `epochDay` MUST contain one of its instants, t₀, and φ = t₀ − `epochDay`. Months then start on the day of each mean new moon, or years on the day of each mean solar instant.
- A lunisolar calendar also needs a solar instant tₛ that makes year `epochYear` start at lunation 0: within (t₀ − M, t₀\] for `onOrAfter`, \[t₀ − M / 2, t₀ + M / 2) for `nearest`, or \[t₀, t₀ + M) for `onOrBefore`. Then δ = tₛ − t₀, and year y's mean solar start is tₛ + (y − e) × Y.
- The editor snaps `epoch` forward to the start of the first local day that qualifies. A change to the bodies that moves a cycle or the day re-snaps it in every aligned calendar that follows the cycle.

With `align: manual`, φ is `phaseNano` / 10⁹ and δ = 0, so the mean solar start of `epochYear` is `epochDay` + φ.

- **Solar.** Years have ⌊Y⌋ or ⌈Y⌉ days, and leap years spread as evenly as Y allows. With Y = 365.2422 and φ = 0, years 5, 9, 13 and 17 of the first 20 are leap years, and years 1 to 400 hold 96.
- **Lunar.** Lunations have ⌊M⌋ or ⌈M⌉ days. With M = 29.530589, years 1 to 30 hold 11 years of 355 days and 10,631 days in all: the tabular Islamic cycle.
- **Lunisolar.** With onOrAfter, a year starts with the first lunation that starts on or after its mean solar start, so 0 to M days after it. With nearest it starts within M / 2 days either side, and with onOrBefore 0 to M days before. Every rule gives each year R̄ or R̄ + 1 months and starts epochYear on epochDay. With the cycles above, 7 years in 19 have 13 months.

**Month sequence.** The regular months present in each year, taken in order year after year, form the month sequence. Month shifts move along it (see Time differences). In a solar calendar without leap months it repeats every R months; in a lunar or lunisolar mean calendar it is the sequence of lunations. `monthsBefore(y)` is the number of sequence months from the start of `epochYear` to the start of y, negative before it.

## Day and date conversion

A date is (y, m, d): an astronomical year, a month index into `months` (counting intercalary and leap months, from 0), and a day of the month from 1. Displays use the month's name, never its index, and the year in the calendar's `yearNumbering`.

**Year starts.** `yearStart(y)` comes from the calendar's structure (see Year structure). The calendar's range covers the days `yearStart(minYear)` to `yearStart(maxYear + 1) − 1`.

**Instant to date.** An instant t shows the date of its local day n (see Local days); a display may add the local time of day as `hh:mm`, a local hour being a 24th of the day. For any day n of the timeline span:

- y is the largest year with `yearStart(y) ≤ n`, found by binary search over the year-start table.
- Let o = n − `yearStart(y)`. Walk the months in order, subtracting `length(m, y)` while o ≥ `length(m, y)`. Months of length 0 are passed over.
- The date is (y, m, o + 1).

**Date to day.** A date is valid when `minYear` ≤ y ≤ `maxYear`, m is a month index, and 1 ≤ d ≤ `length(m, y)`. Its day is `yearStart(y)` plus the lengths of the months before m in y, plus d − 1. An invalid date has no day. Input MUST reject it, or offer the nearest valid date; it MUST NOT be stored. A date entered without a time is the instant its local day starts; with a local time `hh:mm`, the first whole second at or after that share of the day.

**Outside the range or the span.**

- A day of the timeline span outside the calendar's range displays as before or after that calendar, such as “after Reckoning”, never as Past or Future, which mean indeterminate.
- A valid date whose instant falls outside the timeline span cannot be an exact instant (`event.invalid`). Input offers indeterminate past or future instead.
- The sentinels display as Past and Future in every calendar.

**Compiled form.** The kernel compiles a calendar to typed arrays: year starts and `monthsBefore` for every year with a day in the timeline span or the calendar's range, plus the year after, and month lengths per year. They are rebuilt when the calendar, the timeline span or a cycle it follows changes. Year starts beyond those years are only needed when editing calendars, and are computed on demand.

## Weekdays

The weekday of day *n* in a calendar is its index into `weekdays`:

```latex
\mathrm{weekday}(n) = (n - \mathrm{epochDay} + \mathrm{epochWeekday}) \bmod W
```

- `epochWeekday` is the weekday of local day 0, the day that starts at `epoch`, the first day of `epochYear`.
- **Continuous.** Weeks run without a break through month ends, year ends and intercalary days.
- **Week start.** A week starts on `weekdays[0]`. This fixes the weeks of `toStart(week)`, `toEnd(week)` and `nth(n, week, within, fit)`.
- **Per calendar.** Each calendar has its own weekdays. Week units and weekday operations use the weekdays of the calendar they are evaluated in.
