# Calendars

Calendar arithmetic, exactly: how a calendar turns instants into dates and back, and how weekdays, ages and calendar edits are computed. It is normative, part of the [project format](../README.md), and binds the calendar kernel, the pure calendar leaf module and every other client.

| Document | Covers |
| --- | --- |
| [Timeline and calendars](./timeline.md) | Instants, local days, the counter |
| [Astronomical characteristics](./astronomical.md) | The day, year and month taken from bodies |
| [Definition and validity](./definition.md) | Fields and computability rules |
| [Dates](./dates.md) | Year numbering, year structure, conversion, weekdays |
| [Age](./age.md) | Age in a calendar |
| [Editing](./editing.md) | Keep moments, keep labels, range shrink |
| [Worked examples](./examples.md) | Golden vectors |

Two further parts of calendar arithmetic aren't implemented yet: [time differences](../../requirements/time-differences.md) and [recurrence periods](../../requirements/recurrences.md).

Throughout, `mod` is floored modulo: the result has the sign of the divisor, so `-1 mod 7 = 6`. Division is floored. Stored years use astronomical numbering: year 0 exists, and years before it are negative. A calendar may show and accept them in eras instead.
