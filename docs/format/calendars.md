# Calendars — Specification

Dec 7, 2026 · @Xav

## Overview

This document defines calendar arithmetic exactly. It covers how a calendar turns instants into dates and back, and how weekdays, time differences, recurrence periods, ages and calendar edits are computed. Two clients that follow it give the same date, weekday and time-difference result for every input.

- **Scope.** The arithmetic behind every `calendar` entity, and every operation that reads one. The stored shape of calendars, the timeline's span and the bodies calendars follow is in the [data model](./data-model.md) and [`schemas/`](../../schemas/); the [Project Format specification](./specification.md#validity) says what makes a project fail to open, using the computability rules below.
- **Status.** Normative, part of the Project Format. It binds the calendar kernel, the pure calendar leaf module and every other client. Where the [Timeline System design spec](../design/timeline-system.md) and this document differ on arithmetic, this document wins.
- **Conformance.** The worked examples at the end are golden vectors. The TypeScript kernel and any WASM version MUST reproduce them exactly.
- The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are to be read as in RFC 2119.

Throughout, `mod` is floored modulo: the result has the sign of the divisor, so `-1 mod 7 = 6`. Division is floored. Stored years use astronomical numbering: year 0 exists, and years before it are negative. A calendar may show and accept them in eras instead (see Year numbering).

## Timeline and calendars

The timeline owns time; calendars only name it. Every stored moment is an **instant**: a whole number of SI seconds from t = 0, the same on every world. Every comparison between moments compares instants. No calendar is primary, and none is built into the timeline: each calendar is a display, an input method and a calculator over the same instants, counting the days of its own world.

|  | Timeline | Each calendar |
| --- | --- | --- |
| Span | `span`, `min` to `max`, in seconds: defines indeterminate past and future; every exact instant falls in it | `range` limits only its own display and input |
| Unit | The SI second, for every span and comparison | Counts whole local days: its world's mean solar day |
| Year and month lengths | Astronomical characteristics, in seconds | Approximates them with whole-day months and years |
| Arithmetic | Adds and compares seconds | Evaluates day, week, month and year steps in its local days, and returns an instant |
| Weekdays | None | Its own `weekdays`, aligned by its epoch |

- **Timeline span.** `min` ≤ `max`, both between −(2⁵³ − 2) and 2⁵³ − 2: about ±285 million years. The two values outside, ∓(2⁵³ − 1), are the past and future sentinels.
- **Local days.** A calendar's **clock** turns instants into its own days: its `epoch`, the instant its local day 0 starts, and its day length `dayNs`, its world's mean solar day in whole nanoseconds (see The day). Local day n is the instants t with ⌊(t − epoch) × 10⁹ / dayNs⌋ = n, computed exactly in integers; it starts at the first whole second on or after epoch + n × dayNs / 10⁹. The time of day is the fraction of the local day passed; a **local hour** is a 24th of the local day, so `06:00` is a quarter of the way through it on every world. Local days are bounded to −2³¹ + 1 … 2³¹ − 2, the kernel's day sentinels lying outside; instants beyond them clamp to the first or last.
- **The arithmetic in days.** Everything below, from year structure to recurrences, is calendar arithmetic in local days. `epochDay` in the formulas is the calendar's local day 0, so the formulas hold as written with `epochDay` = 0; the stored field is `epoch`, an instant.
- **Spans in days.** A span measured in a calendar (one month, three years, the second Monday) is evaluated to an instant before it is stored, compared or combined with anything from another calendar. The kernel never converts one calendar's unit into another's: a lunar month and a solar month, or a day of one world and a day of another, meet only as seconds.
- **Named calendar.** Every time difference, recurrence, age and relative display that uses days, weeks, months or years is evaluated in one named calendar. Differences made only of seconds, minutes and hours need none.
- **Display.** Any instant can be formatted in any calendar by the pure leaf module, or on the **counter**: time since t = 0 in SI units (see The counter). Which one a view shows is a view setting, `display` in `view.json`, and changes no stored value.
- **Proleptic.** Every calendar computes every day of the timeline span, inside its own range or not, so a time difference can be evaluated anywhere on the timeline.

### The counter

Without a display calendar, an instant is shown as time since t = 0: `t = 1,234 d 04:05:06` below 100,000 days, where a day here is the standard 86 400 s; `t = 12,345.67 yr` in Julian years (365.25 days) below a million years; then `Myr` and `Gyr`. Negative instants take a minus sign, and the sentinels read Past and Future. Typed values take the same form or a number and a unit (`s`, `min`, `h`, `d`, `yr`, `kyr`, `Myr`, `Gyr`); a bare number is seconds. The counter belongs to no world: it is the same for every calendar, and never names a date.

## Astronomical characteristics

Calendars read the lengths they approximate from the project's [bodies](../design/astronomy.md). A calendar names up to two of them:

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

## Definition and validity

A calendar is a view onto the timeline's instants, in the days of its world. Its fields are those of the `calendar` entity:

| Field | Meaning |
| --- | --- |
| `name` | Display name |
| `kind` | `solar`, `lunar` or `lunisolar` |
| `intercalation` | `rules`: explicit leap rules. `mean`: structure derived from the lengths of the cycles it follows |
| `body`, `satellite` | The bodies whose year and month it follows (see Astronomical characteristics) |
| `align` | Mean intercalation only: `cycles` (default) takes phases from the cycle epochs; `manual` uses `phaseNano` (see Year structure) |
| `phaseNano` | With `align: manual` only: the phase φ in billionths of a day, 0 ≤ φ < 1, default 0, where mean intercalation starts within a cycle |
| `epoch` | The instant, in seconds, at which local day 0 starts, the first day of year `epochYear` |
| `epochYear` | The year that starts on local day 0, astronomically numbered |
| `epochWeekday` | The weekday index of local day 0 |
| `yearNumbering` | How years are shown and typed (see Year numbering) |
| `range` | `minYear` to `maxYear`, inclusive: the years the calendar displays and accepts |
| `months` | Each month's `id`, a permanent UUID; its display `name`; base `length` in days; `intercalary` and `leap` flags (default false); and for an intercalary month, `attach`: `previous` (default) or `next`. Everything that refers to a month uses its `id` |
| `leapMonth` | The id of the month that takes a solar mean year's extra days |
| `yearStart` | Lunisolar mean only: `onOrAfter` (default), `nearest` or `onOrBefore`: which lunation starts a year, relative to its mean solar start |
| `weekdays` | Weekday names, in order; the first one starts the week |
| `leapRules` | Each rule's `every`, `offset`, target `month` id and `days` added; always empty with `mean` intercalation |

Which bodies, month fields and other fields each kind needs depends on its intercalation. A solar calendar names `body` and no `satellite`, a lunar one `satellite` (and may name its parent as `body`), and a lunisolar one both:

| `kind` | `rules` | `mean` |
| --- | --- | --- |
| `solar` | Base `length` per month, `leapRules` | Base `length` per month summing to at most ⌊Y⌋, `leapMonth` |
| `lunar` | Base `length` per month, `leapRules` | No `length`; no intercalary or leap months |
| `lunisolar` | Base `length` per month, `leapRules`; a leap month has base 0 and takes its days from a rule | Y ≥ M; no `length`; R̄ = ⌊Y / M⌋ regular months that are not leap months, exactly one leap month, no intercalary months |

Y and M are the lengths of the calendar's year and month. A rules calendar doesn't read them except to show drift.

**Regular, intercalary and leap months.** A month flagged `intercalary` holds days that belong to the year but to no regular month, such as festival days. Month arithmetic treats its days as part of the regular month it attaches to: the one before it (`attach: previous`, the default, for end-of-period days such as epagomenal days) or the one after it (`attach: next`, for start-of-period days such as a new-year festival). A month flagged `leap` is a regular month that exists only in some years: in a year where it has 0 days it is absent, and month arithmetic skips it there. Every other month is regular in every year. Let R(y) be the number of regular months present in year y, and W the number of weekdays.

A calendar is computable only if all of these hold. A project whose calendars aren't computable doesn't open ([Project Format, Validity](./specification.md#validity)).

- Month ids and names are unique, a deleted month's id is never reused, and at least one month is regular and not a leap month.
- Weekday names are unique, W ≥ 1, and 0 ≤ `epochWeekday` < W.
- Its fields match its kind and intercalation, as in the table above. Its `body` exists and orbits a star, its `satellite` exists and orbits `body` (or a body that orbits a star), and each gives a cycle: a period that can be computed, more than a day long.
- With `mean` intercalation and `align: cycles`, `epochDay` qualifies as described under Alignment: it contains an instant t₀ of the governing cycle, and a lunisolar calendar also has the solar instant tₛ it needs. Otherwise φ is undefined.
- Every leap rule has `every` ≥ 1 and 0 ≤ `offset` < `every`, and its `month` is a month id of this calendar, as is `leapMonth`.
- `minYear` ≤ `maxYear`.
- In every year with a day in the timeline span or in the calendar's range, every regular month that is not a leap month has at least 1 day, and every leap or intercalary month has at least 0.
- In every run of consecutive intercalary months between two regular months, counted across year ends, every month attached `previous` comes before every month attached `next`.

`epochYear` need not lie inside the range. Year starts outside the range are computed by the same rules (see Day and date conversion).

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
- **Unresolved boundaries.** A boundary whose event is missing ([`reference.broken`](./checks.md#referencebroken)) or has no exact start ([`calendar.eraUnresolved`](./checks.md#calendareraunresolved)) is ignored. Moving the event moves the boundary; no stored day changes. Deleting the event, after confirmation, removes the boundaries that name it, as deleting an event clears the relationship bounds that name it.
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

## Time differences

A time difference applies its operations in order to a starting instant, in its calendar, and returns an instant. The calendar is stored on what owns the difference: a binding's `calendar` for its `min` and `max`, and a recurrence's `calendar` for its `period`, `selector` and `duration`. Either is `null` when no difference it owns needs one. Shifts by `second`, `minute` and `hour` add SI seconds to the instant. Every other operation works in the calendar's local days: the instant's local day n is taken, the operation gives a day, and the result is that day at the same time of day, the first whole second at or after the same share of it. Each takes a day n and returns a day, plus a missed flag that only `nth` can set, and every operation is order-preserving. A difference made only of second, minute and hour shifts needs no calendar; `shift(n, day)` without a calendar adds n × 86 400 s; any other operation names one.

**Notation.** *Y(n)* is the year of *n*. The **month anchor** *A(n)* is *n* itself when *n* is in a regular month. For a day in an intercalary month attached `previous`, it is the last day of the nearest earlier regular month, which may be in the previous year. For one attached `next`, it is the first day of the nearest later regular month, which may be in the next year. Month operations work on *A(n)*, so intercalary days count as the end of the month before them or the start of the month after them. The validity rule on runs of intercalary months keeps *A(n)* order-preserving.

| Operation | Result |
| --- | --- |
| `shift(n, second)`, `shift(n, minute)`, `shift(n, hour)` | The instant plus `n` × 1, 60 or 3600 s |
| `shift(n, day)` | *n* + `n` |
| `shift(n, week)` | *n* + `n` × *W* |
| `shift(n, month)` | Take A(n) as (year, month m, day d), at position p in the month sequence. Move to position p + `n`, carrying into other years by `monthsBefore`. Keep d, or the target month's last day if it is shorter. |
| `shift(n, year)` | The same month index and day in year *Y(n)* + `n`. If the day doesn't exist there, the month's last day. If the month has no days that year, the last day before it. |
| `toStart(week)`, `toEnd(week)` | *n* − weekday(*n*), or that plus *W* − 1 |
| `toStart(month)`, `toEnd(month)` | The first or last day of *A(n)*'s regular month |
| `toStart(year)`, `toEnd(year)` | The first or last day of *Y(n)*, intercalary days included |
| `nth(n, day, within)` | Day `n` of A(n)'s regular month (`within` month, the default) or of Y(n), intercalary days included (`within` year); negative counts from the last day (−1 is the last) |
| `nth(n, weekday(w), within)` | The `n`-th day with weekday `w` in A(n)'s regular month or in Y(n); negative counts from the last. The 5th Friday of a month with 4 misses, unlike `toStart(month) → weekday(w, 5)`, which runs into the next month. |
| `nth(n, week, within, fit)` | The first day of week `n` of A(n)'s regular month (`within` month) or of Y(n) (`within` year). Weeks start on `weekdays[0]`, and `fit` decides which weeks count (see Week fit); it has no default. Negative `n` counts from the last week. |
| `nth(n, month, year)` | The first day of the `n`-th regular month present in Y(n); negative counts from the last. Every month lies wholly inside its year, so it takes no `fit`, and its `within` is always year. |
| `weekday(w, n)` | `n` > 0: the `n`-th day with weekday `w` on or after *n*. `n` < 0: the \|`n`\|-th on or before. |
| `at(month, day)` | Day `day` of the month with id `month` in Y(n), or its last day if shorter. If that month has no days that year, the last day before it. Never misses. |

**Containers.** `nth` counts a unit within a container: days, weekdays and weeks within the month or the year, and months within the year. The month container is A(n)'s regular month; the year container is Y(n), intercalary days included. Every case counts from the start for `n` > 0 and from the end for `n` < 0, and takes `onMiss`.

**Week fit.** With c₀ and c₁ the container's first and last days, and wk(x) the `toStart(week)` of x:

| `fit` | Weeks counted | First week starts | Last week starts |
| --- | --- | --- | --- |
| `full` | Wholly inside the container | wk(c₀ + W − 1) | wk(c₁ + 1) − W |
| `partial` | At least one day inside the container | wk(c₀) | wk(c₁) |

Week `n` > 0 starts (`n` − 1) × W days after the first week's start; week `n` < 0 starts (|`n`| − 1) × W days before the last week's start. The result is always a week's first day, so with `partial` the first week may start before the container. In the Gregorian reference calendar, February 2026 has 3 full weeks, starting Monday Feb 2, 9 and 16, and 5 partial weeks, starting Jan 26 to Feb 23.

**Misses.** When `nth` asks for a unit that doesn't exist (day 31 of a 30-day month, month 14 of 12, full week 4 of a month that has 3, day 366 of a 365-day year), it **clamps** to the nearest one that does. A container with no full week at all gives its first day. Every `nth` takes `onMiss`: with `report`, the default, a clamped result also sets *missed*; with `clamp` it doesn't, so the clamped day stands even in a recurrence that skips. Recurrences use *missed* to skip an instance when `missing` is `skip` (see Recurrence periods); elsewhere the clamped day is the result either way. No other operation misses: shifts fall back to the last real day as the Timeline spec's missing-day rule requires, and `at` falls back the same way.

**Range and sentinels.**

- An operation applied to a sentinel returns it, and so do all the operations after it.
- If any intermediate or final day leaves the timeline span, it becomes the sentinel on that side and stays one.
- A year or month shift whose target year has no day in the timeline span gives the sentinel directly.

**Usable.** A difference is **unusable** if it uses weeks, months, years or any operation but a shift without naming a calendar, if its calendar doesn't exist, if a `weekday` index is not below *W*, an `at` month id names no month of the calendar, or `n` is 0 in `nth` or `weekday`. An unusable difference raises `binding.invalidated` or `recurrence.invalid` wherever it is used.

**Order preservation.** For every operation, a later starting instant never gives an earlier result. The month anchor, the clamping of `nth` and every fallback above were chosen to keep this true, and the golden-vector suite checks it by sweeping every day of several years. A new operation MUST satisfy it before it is added.

## Recurrence periods

Instance *k* of a recurrence is found by applying its `selector` to the start of period *k*, where periods are counted from the period containing `start`. Instances are numbered from 0, and an index keeps its meaning until the rule changes (see Renumbering). Periods and selectors are evaluated in the recurrence's calendar.

**Period starts.** Let *s* be the recurrence's `start` day and *e* its `period.every`.

| `period.unit` | Start of period 0, *P*₀ | Start of period *k* |
| --- | --- | --- |
| `day` | *s* | *s* + *k* × *e* |
| `week` | `toStart(week)` of *s* | *P*₀ + *k* × *e* × *W* |
| `month` | `toStart(month)` of *s* | `shift(k × e, month)` of *P*₀ |
| `year` | `toStart(year)` of *s* | `toStart(year)` of `shift(k × e, year)` of *P*₀ |

Period *k* runs from its start to the day before period *k* + 1 starts. The selector's result is not required to fall inside it.

**Instance *k*:**

1. Apply `selector` to *P*ₖ, giving day *i*ₖ and the *missed* flag.
2. If *missed* and `missing` is `skip`, instance *k* doesn't exist. If `missing` is `fallBack`, the clamped day stands.
3. If *i*ₖ is a sentinel, instance *k* doesn't exist.
4. Otherwise the instance starts on *i*ₖ and ends on `duration` applied to *i*ₖ. An empty duration makes a one-day event.

A missing instance still uses up its index, so later indexes, and the overrides keyed by them, keep their meaning while the rule is unchanged.

**Start.** `start` is always the first day of a period, P₀, and instance 0 always exists. The editor turns the day the user asks for, d, into `start` by snapping forward: counting periods from the one containing d, `start` becomes Pⱼ for the smallest j whose instance exists and starts on or after d. A monthly recurrence on the 1st, asked to start 2026 Mar 15, gets `start` 2026 Apr 1, and its instance 0 is Apr 1. If no period before the end of the timeline span qualifies, the recurrence is invalid (`recurrence.invalid`).

**Re-snap.** An edit that leaves `start` off a period start, or instance 0 missing, re-snaps in the same command. This covers edits to the recurrence's `start`, `period` or `selector`, edits to its calendar, and changes to the bodies that calendar follows. For a calendar edit, d is the old instance 0's day, mapped as the edit maps days.

**Renumbering.** After any change that can move instances (to `start`, `period` or `selector`, to the recurrence's calendar or the bodies it follows, or a re-snap), each override moves to the index whose instance starts at its `expected` instant. Instance starts never decrease with k, so the index is found by binary search. Moving `start` earlier raises indexes and moving it later lowers them, so no index is ever negative: moving the recurrence above to start 2026 Jan 1 moves Apr 1's override from index 0 to 3. An override with no matching instance is **detached**: it moves out of `overrides` into the recurrence's `detached` list, keeping its status, `expected` and content, and holds no index. Renumbering also reattaches a detached override whose `expected` is again the start of an instance that has no override, so an edit that is later reversed by hand restores it. The renumbering is part of the same command and undo step.

**Detached overrides.** They are never applied to an instance, and they raise the dismissable [`recurrence.overrideDetached`](./checks.md#recurrenceoverridedetached) while any remain. The user reattaches one to a chosen instance, which sets its `expected` to that instance's start, or deletes it. A detached `materialized` override keeps its event, which stays on the timeline as an ordinary event; its `recurrence` link loses its `index` until the override is reattached. Deleting a detached `materialized` override keeps the event and removes its `recurrence` link.

**End conditions.**

- `none`: instances continue to the end of the timeline span.
- `count`: only indexes *k* < `count` exist. The count is of indexes, not of instances that exist, so skipped indexes count towards it.
- `timePoint`: instance *k* exists only while *i*ₖ ≤ high(`point`). A future-indeterminate point never ends the series. A past-indeterminate point allows no instance.

**Expansion.** The engine expands only the instances that overlap the window a query asks for. *P*ₖ is computed directly for any *k*, so the first index in a window is found by binary search on *k*. It never iterates from 0.

**Overrides** are applied after expansion:

- `cancelled` removes instance *k*.
- `edited` uses the template with `patch` laid over it, field by field. A `start` or `end` in the patch replaces the computed one.
- `materialized` replaces the instance with its event file.

An override in `overrides` is orphaned (`recurrence.overrideOrphaned`) when instance *k* doesn't exist under the current rule or its start is not `expected`. Renumbering never leaves one so, so this happens only in files changed outside the editor.

## Age and relative display

Ages and relative dates are computed in the calendar the view displays, so they count that calendar's years and months: 10,000 days after a birth is age 27 in the Gregorian reference calendar and 28 in the lunar Crescent calendar (see Worked examples). Both count whole years first, then months, then days, using the shift operations above. A day that doesn't exist in a later year (a leap day, say) therefore falls on the last real day before it, as the Timeline spec's age rule requires.

**Age.** The age on day *r* of someone born on day *b* is the largest *a* ≥ 0 with `shift(a, year)(b)` ≤ *r*. Before *b* there is no age.

- The birth day is the birth event's `start`.
- If it is bounded, the age is a range. The low end comes from the latest possible birth, high(`start`), and the high end from the earliest, low(`start`). It shows as one number when both ends agree, such as “23”, or as “23–24”.
- An indeterminate or unknown birth gives no age.

**Relative difference.** From an earlier day *a* to a later day *b*:

1. *y* is the largest count with `shift(y, year)(a)` ≤ *b*. Let *a*₁ = `shift(y, year)(a)`.
2. *m* is the largest count with `shift(m, month)(a₁)` ≤ *b*. Let *a*₂ = `shift(m, month)(a₁)`.
3. *d* = *b* − *a*₂.

The display is “*y*y *m*m *d*d ago”, leaving out zero parts, or “today” when all three are 0. Week units are never used.

**Against the reference cursor:**

| Point | Relative display |
| --- | --- |
| Exact, before or on the reference day | The difference, “ago” |
| Exact, after it | **Future**, even when the date is known |
| Bounded | Its low and high ends, each shown as above, as a range |
| Indeterminate | **Past** or **Future** |

The abbreviations and words are UI strings, which a client MAY localise. The numbers are normative.

## Editing a calendar

A calendar edit is one `calendar.edit` command and one undo step. The user chooses keep moments or keep labels as part of the edit. Changing a calendar's `epoch`, `epochYear`, `kind`, `intercalation`, `align`, `phaseNano`, `body` or `satellite` is an edit too, and so is a change to the bodies that changes a calendar's day, for that calendar, or the length or epoch of a cycle, once for each calendar that follows it in mean intercalation. Such a change is still one command (`body.create`, `body.edit`, `body.setParent` or `body.delete`), which takes the same mode: keep labels keeps the dates of the first such calendar in the timeline's `calendars` order, and the other calendars are mapped as below. Without a mode the engine refuses it with `needsMode`, so the client can ask. A body a calendar follows or is kept on can't be deleted, and a change that leaves a calendar without its year, month or day is refused.

**Keep moments.** No stored instant changes, so some show new dates. Bindings and recurrences re-evaluate under the new calendar. That can raise `binding.rangeViolated`, `binding.invalidated` or `recurrence.overrideOrphaned`.

**Keep labels.** Every stored exact instant is mapped so that it shows the same date in the edited calendar as before, at the same local time of day:

1. Convert the instant's local day under the old calendar to a date (*y*, *m*, *d*) under the old calendar, using extended year starts if it lies outside the old range.
2. Convert the date back under the new calendar, and take the same share of the new local day. Months are matched by id, so renaming, inserting or reordering months keeps every date in its month. A day past the month's new length falls back to its last day. A month whose id no longer exists, or a month with no days, falls back to the last real day before it in that year; for a deleted month, that is the end of the nearest earlier month of the old order that still exists.

The mapping is order-preserving, so it never makes a valid event invalid. It applies to:

- exact time points and exact endpoints of bounded points, in events and in recurrence `end` points and `edited` patches;
- recurrence `start` and override `expected`, so overrides stay attached;
- the cursors in `view.json`;
- the `epoch` of every other calendar, so the other calendars stay aligned with the moments they label. An other calendar with `mean` intercalation and `align: cycles` is not mapped: its `epoch` is re-snapped forward from the mapped instant, since it must stay on a cycle instant.

Era boundaries need no mapping: they point at events, whose instants are mapped.

**Range shrink.** If, after the edit, exact instants fall outside the timeline span, the engine returns `needsConfirmation` with kind `shrinkRange`, listing the entities affected. A change to the timeline span itself is handled the same way. On confirmation:

- each exact instant before the span becomes indeterminate past, and each one after it indeterminate future, including the endpoints of bounded points;
- a bounded point whose two endpoints become the same indeterminate value becomes that indeterminate point;
- the cursors are clamped into the span;
- a recurrence whose `start` falls outside cannot be converted, since its start must be exact, and raises `recurrence.invalid` until the user fixes it.

A calendar's range limits only its own display and input, so shrinking it never needs confirmation.

## Worked examples

These values were computed by a reference implementation of this document, and its Gregorian conversion and weekdays were checked against an independent date library over 20,000 random days. They seed the calendar kernel's golden-vector suite. Months, bodies and calendars are written by name throughout; their ids are arbitrary UUIDs. All test calendars share one timeline, whose span is −62135596800 to 253402300799 s (the Gregorian reference calendar's years 1 to 9999), and its bodies: the Sun; Earth, with a solar day of exactly 24 hours, so every test calendar counts days of 86 400 s, all with `epoch` 0 unless stated; Earth also has an orbital period of 365.2422 days, its mean longitude 0 at day 11036.3160 (the mean March equinox of 2000 Mar 20); and the Moon, whose synodic period is 29.530589 days, a mean new moon at day 10962.7597 (2000 Jan 6). The year follows Earth, the month the Moon. The orbits' exact given values are in `packages/engine/test/golden/calendar/timeline.json`. Days in the vectors below count standard days of 86 400 s from t = 0: day n starts at t = n × 86 400, which for a calendar with `epoch` 0 is its local day n. A snapped `epoch` is given as the day it starts.

**Gregorian reference calendar.** `epochYear` 1970, `epoch` 0 and `epochWeekday` 3 (Thursday, with weeks starting Monday), range 1 to 9999, and the leap rules under Year structure. Solar kind, rules intercalation, era numbering with BC and AD. Its local days are Unix days.

| Input | Result | Days |
| --- | --- | --- |
| Day 0 | 1970 Jan 1, Thursday | 0 |
| Day −719162 | 1 Jan 1, Monday (start of the span) | −719162 |
| 2000 Feb 29 | Tuesday | 11016 |
| `shift(1, month)` from 2023 Jan 31 | 2023 Feb 28 | 19388 → 19416 |
| `shift(1, month)` from 2024 Jan 31 | 2024 Feb 29 | 19753 → 19782 |
| `shift(1, year)` from 2024 Feb 29 | 2025 Feb 28 | 19782 → 20147 |
| `shift(2, month) → toStart(month) → nth(3, day)` from 2024 Nov 15 | 2025 Jan 3 | 20042 → 20091 |
| `toEnd(year) → weekday(Monday, −1)` from 2026 Jun 10 | 2026 Dec 28 | 20614 → 20815 |
| `nth(31, day)` from 2026 Apr 10 | 2026 Apr 30, missed | 20553 → 20573 |
| `nth(31, day, onMiss: clamp)` from 2026 Apr 10 | 2026 Apr 30, not missed | 20553 → 20573 |
| `nth(256, day, year)` from 2026 Jun 10 | 2026 Sep 13 | 20614 → 20709 |
| `nth(366, day, year)` from 2026 Jun 10 | 2026 Dec 31, missed | 20614 → 20818 |
| `nth(5, weekday(Friday), month)` from 2026 Jan 10 | 2026 Jan 30 | 20463 → 20483 |
| `nth(5, weekday(Friday), month)` from 2026 Feb 3 | 2026 Feb 27, missed (4 Fridays) | 20487 → 20511 |
| `nth(53, weekday(Monday), year)` from 2026 Jun 10 | 2026 Dec 28, missed (52 Mondays) | 20614 → 20815 |
| `nth(−1, week, month, full)` from 2026 Feb 3 | 2026 Feb 16 | 20487 → 20500 |
| `nth(−1, week, month, partial)` from 2026 Feb 3 | 2026 Feb 23 | 20487 → 20507 |
| `nth(1, week, month, partial)` from 2026 Feb 3 | 2026 Jan 26 (the week holding Feb 1) | 20487 → 20479 |
| `nth(4, week, month, full)` from 2026 Feb 3 | 2026 Feb 16, missed (3 full weeks) | 20487 → 20500 |
| `nth(1, week, year, full)` from 2026 Jun 10 | 2026 Jan 5 | 20614 → 20458 |
| `nth(1, week, year, partial)` from 2026 Jun 10 | 2025 Dec 29 | 20614 → 20451 |
| `nth(52, week, year, full)` from 2026 Jun 10 | 2026 Dec 21, missed (51 full weeks) | 20614 → 20808 |
| `nth(53, week, year, partial)` from 2026 Jun 10 | 2026 Dec 28 | 20614 → 20815 |
| `at(Feb, 31)` from 2026 Jul 4 | 2026 Feb 28 | 20638 → 20512 |
| `shift(−2, year)` from 2 Mar 1 | Past (sentinel: year 0 starts before the timeline span) | −718738 → −2³¹ |
| Age, born 2000 Feb 29, on 2001 Feb 27 / 2001 Feb 28 / 2004 Feb 28 / 2004 Feb 29 | 0 / 1 / 3 / 4 |  |
| Relative, 2024 Jan 31 to 2024 Mar 1 | 1m 1d |  |
| Relative, 2020 Feb 29 to 2026 Dec 7 | 6y 9m 9d |  |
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
| `shift(1, month)` from 3 Midwinter 2 | 4 Frostmonth 30 (anchored to 3 Darkmonth 30) | 1458 → 1491 |
| `toStart(month)` from 3 Midwinter 2 | 3 Darkmonth 1 | 1458 → 1427 |
| `shift(1, month)` from 4 Yule 1 | 4 Thawmonth 1 (anchored to 4 Frostmonth 1) | 1460 → 1492 |
| `toStart(month)` from 4 Yule 1 | 4 Frostmonth 1 | 1460 → 1462 |
| `nth(1, day, year)` from 4 Frostmonth 9 | 4 Yule 1 (intercalary days count in the year) | 1470 → 1460 |
| `shift(1, year)` from 4 Midsummer 1 | 5 Sunmonth 30 (no Midsummer in year 5) | 1642 → 2007 |
| `shift(4, year)` from 4 Midsummer 1 | 8 Midsummer 1 | 1642 → 3103 |
| `nth(7, month, year)` from 4 Frostmonth 9 | 4 Haymonth 1 (intercalary months not counted) | 1470 → 1643 |
| `weekday(Sunday, 1)` from 3 Darkmonth 30 | 3 Midwinter 1 | 1456 → 1457 |
| `nth(1, week, month, partial)` from 4 Frostmonth 9 | 3 Midwinter 2 (the week runs through intercalary days) | 1470 → 1458 |
| Day 500000 | after Reckoning (1368 Darkmonth 20 lies outside the range) | 500000 |

**Crescent test calendar.** Lunar kind, mean intercalation, following Moon, `align: manual`, `phaseNano` 0. `epochYear` 1, `epoch` 0, `epochWeekday` 3 with the Gregorian weekdays, astronomical numbering, range 1 to 1000. Twelve months: Wolf, Snow, Worm, Pink, Flower, Strawberry, Buck, Sturgeon, Corn, Hunter, Beaver, Cold.

| Input | Result | Days |
| --- | --- | --- |
| Day 0 | 1 Wolf 1, Thursday | 0 |
| Year 1 | Months of 29 and 30 days alternating, 354 days |  |
| Day 354 | 2 Wolf 1, Monday | 354 |
| Years 1 to 30 | 355 days in years 3, 6, 9, 11, 14, 17, 20, 22, 25, 28 and 30; year 31 starts on day 10631 | 10631 |
| `shift(1, month)` from 1 Snow 30 | 1 Worm 29 | 58 → 87 |
| Age, born day 0, on day 10000 (29 Worm 20) | 28 |  |
| Same calendar with `align: cycles`, asked to start on day 0 | `epoch` snaps to the start of 1970 Jan 7, the day of the first mean new moon (6.911181), so φ = 0.911181; year 2 starts 1970 Dec 28, and lunation 693 starts 2026 Jan 18 | 6; 361; 20471 |

**Tide test calendar.** Lunisolar kind, mean intercalation, following Sun and Moon, `yearStart: onOrAfter`, `align: manual`, `phaseNano` 0. `epochYear` 1, `epoch` 0, `epochWeekday` 3 with the Gregorian weekdays, range 1 to 1000. Months in order: Aster, Briar, Cinder, Dew, Elm, Fern, Fern II (leap), Gale, Hazel, Iris, Juniper, Kestrel, Larch.

| Input | Result | Days |
| --- | --- | --- |
| Years 1 to 19 | 13 months in years 1, 3, 6, 9, 11, 14 and 17 |  |
| Start of year 2 | 2 Aster 1, 18 days after the mean solar start, 365.2422 | 383 |
| `shift(1, month)` from 1 Fern 15 | 1 Fern II 15 | 161 → 191 |
| `shift(12, month)` from 1 Fern 15 | 2 Elm 15 (the leap month counts) | 161 → 516 |
| `shift(1, year)` from 1 Fern II 10 | 2 Fern 30 (no Fern II in year 2) | 186 → 560 |
| `nth(13, month, year)` from 1 Fern II 10 | 1 Larch 1 | 186 → 354 |
| `nth(13, month, year)` from 2 Aster 1 | 2 Larch 1, missed (year 2 has 12 months) | 383 → 708 |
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

**Order sweep.** For each calendar, every operation in the tables above, and its variants with other counts and units, is applied to every day of a 20-year window. Each result MUST be no earlier than the previous day's result.

## Open questions

Each has a provisional answer above, so the kernel can be built now. Changing one changes the golden vectors with it.

- [ ] **Leap-month placement.** Mean lunisolar calendars have exactly one leap month in a fixed place, and rules calendars cover any fixed cyclic placement. A leap month placed by the sky, as in the Chinese calendar, where the first lunation without a major solar term is the leap month, is a planned extension: leapPlacement terms, which also needs a terms-based year start.
