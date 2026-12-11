# Time differences

Normative, part of the [project format](../format/README.md). Not implemented, apart from the month and year arithmetic that ages and calendar edits use. Building it also unblocks [cascading move bindings](./bindings.md#when-time-differences-are-built).

## Purpose

A time difference is an ordered list of operations applied to a starting instant, in one named calendar. Bindings, recurring events, approximate radii and relative display all use this one mechanism.

## Arithmetic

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

**Misses.** When `nth` asks for a unit that doesn't exist (day 31 of a 30-day month, month 14 of 12, full week 4 of a month that has 3, day 366 of a 365-day year), it **clamps** to the nearest one that does. A container with no full week at all gives its first day. Every `nth` takes `onMiss`: with `report`, the default, a clamped result also sets *missed*; with `clamp` it doesn't, so the clamped day stands even in a recurrence that skips. Recurrences use *missed* to skip an instance when `missing` is `skip` (see Recurrence periods); elsewhere the clamped day is the result either way. No other operation misses: shifts fall back to the last real day as the missing-day rule requires, and `at` falls back the same way.

**Range and sentinels.**

- An operation applied to a sentinel returns it, and so do all the operations after it.
- If any intermediate or final day leaves the timeline span, it becomes the sentinel on that side and stays one.
- A year or month shift whose target year has no day in the timeline span gives the sentinel directly.

**Usable.** A difference is **unusable** if it uses weeks, months, years or any operation but a shift without naming a calendar, if its calendar doesn't exist, if a `weekday` index is not below *W*, an `at` month id names no month of the calendar, or `n` is 0 in `nth` or `weekday`. An unusable difference raises `binding.invalidated` or `recurrence.invalid` wherever it is used.

**Order preservation.** For every operation, a later starting instant never gives an earlier result. The month anchor, the clamping of `nth` and every fallback above were chosen to keep this true, and the golden-vector suite checks it by sweeping every day of several years. A new operation MUST satisfy it before it is added.

## Examples

- **2 years later:** `shift(2, year)`
- **3rd day of the month after next:** `shift(2, month) → toStart(month) → nth(3, day)`
- **Last Moonday of the year:** `toEnd(year) → weekday(Moonday, -1)`

Further operations are added as use cases appear, each proven order-preserving before it is added. A binding's minimum can land after its maximum for some anchors ("+1 month" vs "+30 days" from a 31-day month); this is checked per anchor and raises a warning.

## Golden vectors

The calendars are those of the [worked examples](../format/calendars/examples.md).

**Gregorian reference calendar**

| Input | Result | Days |
| --- | --- | --- |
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

**Reckoning test calendar**

| Input | Result | Days |
| --- | --- | --- |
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

**Crescent test calendar**

| Input | Result | Days |
| --- | --- | --- |
| `shift(1, month)` from 1 Snow 30 | 1 Worm 29 | 58 → 87 |

**Tide test calendar**

| Input | Result | Days |
| --- | --- | --- |
| `shift(1, month)` from 1 Fern 15 | 1 Fern II 15 | 161 → 191 |
| `shift(12, month)` from 1 Fern 15 | 2 Elm 15 (the leap month counts) | 161 → 516 |
| `shift(1, year)` from 1 Fern II 10 | 2 Fern 30 (no Fern II in year 2) | 186 → 560 |
| `nth(13, month, year)` from 1 Fern II 10 | 1 Larch 1 | 186 → 354 |
| `nth(13, month, year)` from 2 Aster 1 | 2 Larch 1, missed (year 2 has 12 months) | 383 → 708 |

**Order sweep.** For each calendar, every operation in the tables above, and its variants with other counts and units, is applied to every day of a 20-year window. Each result MUST be no earlier than the previous day's result.
