# Timeline and calendars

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

## The counter

Without a display calendar, an instant is shown as time since t = 0: `t = 1,234 d 04:05:06` below 100,000 days, where a day here is the standard 86 400 s; `t = 12,345.67 yr` in Julian years (365.25 days) below a million years; then `Myr` and `Gyr`. Negative instants take a minus sign, and the sentinels read Past and Future. Typed values take the same form or a number and a unit (`s`, `min`, `h`, `d`, `yr`, `kyr`, `Myr`, `Gyr`); a bare number is seconds. The counter belongs to no world: it is the same for every calendar, and never names a date.
