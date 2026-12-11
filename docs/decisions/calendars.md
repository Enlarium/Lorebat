# Decisions: calendars and time

## Calendars specification

*Dec 7, 2026 · [Calendars](../format/calendars/README.md), [specification](../format/versioning.md), [`timeline.schema.json`](../../schemas/entities/timeline.schema.json), [`calendar.schema.json`](../../schemas/entities/calendar.schema.json)*

- **Question.** Calendar arithmetic lived in the Timeline spec as prose, with a primary calendar and only explicit leap rules. How do two clients agree on every date, weekday and time difference, and how are lunar and lunisolar calendars modelled?
- **Decision.** [Calendars](../format/calendars/README.md) is a normative part of the format, with golden vectors.
  - **No primary calendar.** The timeline owns a `span`, which defines indeterminate past and future. Every calendar is an equal view onto it.
  - **Two kinds of structure.** Explicit leap rules (`rules`), or mean year and month lengths (`mean`), as solar, lunar or lunisolar calendars.
  - **Month ids.** Months, leap rules, `leapMonth` and `at` name months by a permanent id, so renames and reorders never break them and keep-labels edits match months across an edit.
  - **Year numbering.** Years stay astronomical in storage. `yearNumbering` shows them as two eras or as named eras that begin at events.
  - **Time differences.** `at(month, day)` replaces `lastValid`. `nth` counts days, weekdays, weeks and months within a month or year. `fit` (`full` or `partial`) defines "nth week". `onMiss` decides whether a clamped `nth` counts as missed.
  - **Weekdays.** `epochWeekday` is the weekday of local day 0.
- **Decisions made while adopting it:**
  - **The named calendar is stored on the owner.** Bindings and recurrences carry a `calendar`, which is null when their differences use only days. A null or broken calendar that a difference needs makes it unusable.
  - **Exact decimals are stored as integers** in billionths of a day (such as `phaseNano`), because canonical form allows only integers, and every stored number stays below 2⁵³ and JSON readers parse it exactly.
  - **Months have UUID ids**, never reused, as the rest of the format does.
  - **Keep labels re-snaps aligned calendars.** The other calendars' `epochDay`s are mapped, except calendars with `mean` intercalation and `align: cycles`, which are re-snapped forward from the mapped day so they stay on a cycle instant.
  - **A broken alignment is fatal.** A calendar with `align: cycles` whose epoch day holds no instant of its governing cycle has no phase, so it can't be computed.
  - **`calendar.eraUnresolved` is dismissable.** Its subjects are the calendar and the event. A missing boundary event is `reference.broken` instead. Deleting a boundary event asks for confirmation, like relationship bounds.
  - **`fit` has no default** and is written only for weeks. `nth` over months always counts within the year.
  - **Detached overrides go in a separate list.** A recurrence keeps them in `detached`, with no index, in ascending `expected`, and raises the dismissable `recurrence.overrideDetached` while any remain. A detached materialized event keeps `recurrence: { rule }` without an `index`. Renumbering reattaches one automatically when an instance again starts on its `expected`. `recurrence.overrideOrphaned` now covers only indexed overrides that don't match, which the editor never writes.
  - **A recurrence whose `start` is off its period 0**, or whose instance 0 is missing, fires `recurrence.invalid`. The editor re-snaps such edits in the same command, so only files from outside reach it.
- **Why.** Calendar arithmetic decides where bindings and recurrences land, which is stored data, so it must be exact and shared by every client. Taking the span away from any one calendar lets calendars be added, edited or removed without moving the edges of time.
- **Still open.** Leap months placed by the sky (Chinese-style solar terms), recorded under [Open questions](../requirements/calendar-editing.md#sky-placed-leap-months).

## Calendars follow bodies

*Dec 9, 2026 · [calendars](../format/calendars/astronomical.md), [astronomy](../astronomy/calendars.md)*

- **Question.** Should the timeline keep its own copy of the year, the month and the day, or take them from the bodies?
- **Decision.** From the bodies. A calendar names `body`, a body orbiting a star, whose orbital period is its year, and `satellite`, a body orbiting it, whose synodic period is its month. Rules calendars name them too, for drift.
  - **Exact cycles.** A cycle's length and reference instant are rounded to billionths of a day before the calendar kernel sees them.
  - **Edits that move calendars.** A body command that changes a calendar's day, year or month is a calendar edit, rejected with `needsMode` until a mode is given. A body a calendar follows can't be deleted.
- **Why.** Two copies of the same numbers drift apart. Rounding to an exact decimal at the boundary keeps the calendar arithmetic exact, which was the reason for the copies.

## Instants in SI seconds

*Dec 10, 2026 · [calendars](../format/calendars/timeline.md), [data model](../format/data-model/time.md#timepoint), [specification](../format/versioning.md), [astronomy](../astronomy/calendars.md)*

- **Question.** Stored moments were day numbers, and a day lasted the home world's solar day, so the timeline and astronomy carried a hidden canonical world, and a calendar of another world couldn't count its own days. What should a moment be?
- **Decision.** An **instant**: a whole number of SI seconds from t = 0.
  - **Everything stored in time is an instant.** A time point's `t`, the timeline's `span` `{ min, max }`, the cursors, a recurrence override's `expected`, a calendar's `epoch` (the start of its local day 0) and a body orbit's `epoch`.
  - **Each calendar counts its own world's days.** Its day is the mean solar day of the body it is kept on (`body`, or the satellite's parent for a lunar calendar), rounded to whole nanoseconds; its cycles are measured in it. The calendar kernel is unchanged: it still works in whole local days, and a clock (`epoch`, `dayNs`) turns them into instants exactly, in integers. A world without a solar day keeps no calendar. A body edit that changes a calendar's day is a calendar edit of it, asking keep labels or keep moments.
  - **No home world.** There is none. Periods are typed and shown in SI units, hours, Earth days of 86 400 s and Julian years.
  - **Display.** `view.json` gains `display`, the calendar each view (timeline, astronomy) shows, or null for the **counter**: time since t = 0 as `t = 1,234 d 04:05:06`, then Julian `yr`, `Myr` and `Gyr`. `view.setDisplay` sets it; deleting a calendar resets views that show it. New projects show the Gregorian calendar in both.
  - **Time of day.** Dates take an optional local `hh:mm`, a local hour being a 24th of the calendar's day; time differences gain `second`, `minute` and `hour` shifts, and a `day` shift without a calendar is 86 400 s.
- **Why SI seconds.** They belong to no world, so every calendar meets the others only as seconds, and they are the unit the orbit kernels already worked in. Whole seconds in a JSON number reach ±2⁵³ s, about ±285 million years, which spans any history a timeline holds, and stay exact. Milliseconds would cut that range to ±285 thousand years for a precision no event needs; nanoseconds as bigints would be exact everywhere but aren't plain JSON numbers and cost every comparison. Deep astronomical time (a star's age) stays a quantity, not an instant. Sub-second precision, where it matters, lives in the clocks: a day is exact to the nanosecond, so day boundaries don't drift.
