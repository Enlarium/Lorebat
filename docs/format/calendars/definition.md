# Definition and validity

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

A calendar is computable only if all of these hold. A project whose calendars aren't computable doesn't open ([Project Format, Validity](../validity.md)).

- Month ids and names are unique, a deleted month's id is never reused, and at least one month is regular and not a leap month.
- Weekday names are unique, W ≥ 1, and 0 ≤ `epochWeekday` < W.
- Its fields match its kind and intercalation, as in the table above. Its `body` exists and orbits a star, its `satellite` exists and orbits `body` (or a body that orbits a star), and each gives a cycle: a period that can be computed, more than a day long.
- With `mean` intercalation and `align: cycles`, `epochDay` qualifies as described under Alignment: it contains an instant t₀ of the governing cycle, and a lunisolar calendar also has the solar instant tₛ it needs. Otherwise φ is undefined.
- Every leap rule has `every` ≥ 1 and 0 ≤ `offset` < `every`, and its `month` is a month id of this calendar, as is `leapMonth`.
- `minYear` ≤ `maxYear`.
- In every year with a day in the timeline span or in the calendar's range, every regular month that is not a leap month has at least 1 day, and every leap or intercalary month has at least 0.
- In every run of consecutive intercalary months between two regular months, counted across year ends, every month attached `previous` comes before every month attached `next`.

`epochYear` need not lie inside the range. Year starts outside the range are computed by the same rules (see Day and date conversion).
