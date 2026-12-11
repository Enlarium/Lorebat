# Time entities and objects

## TimePoint

Uses `state` as its discriminator:

```json
{ "state": "exact", "t": 4165430400 }
{ "state": "indeterminate", "dir": "past" }
{ "state": "bounded", "start": <Endpoint>, "end": <Endpoint> }
{ "state": "unknown" }
```

- An **Endpoint** is an exact or indeterminate TimePoint.
- `t` is an **instant**: whole SI seconds from t = 0, the same on every world and independent of any calendar. Calendars count their own world's days over it ([Calendars](../calendars/timeline.md)).
- Approximate entry is not stored, since it is a way of entering a bounded point. The editor MAY show a bounded point as "midpoint ± radius" again when its span is symmetric in one calendar unit; otherwise it shows the range. See the [decision](../../decisions/format.md#approximate-entry-metadata).

## TimeDifference

An ordered array of operations:

```json
[
  { "op": "shift", "n": 2, "unit": "month" },
  { "op": "toStart", "unit": "month" },
  { "op": "nth", "n": 3, "unit": "day" }
]
```

The owner of a TimeDifference, a binding or a recurrence, names the calendar it is evaluated in.

| op | Fields |
| --- | --- |
| `shift` | `n` (int), `unit` (`second`/`minute`/`hour`/`day`/`week`/`month`/`year`). Seconds, minutes and hours are SI; a day is the calendar's local day, or 86 400 s without a calendar. |
| `toStart`, `toEnd` | `unit` (`week`/`month`/`year`) |
| `nth` | `n` (int, non-zero, negative counts from the end), `unit` (`day`/`weekday`/`week`/`month`), `weekday` (with `unit: "weekday"` only), `within?` (`month`/`year`, default `month`; `year` with `unit: "month"`), `fit` (`full`/`partial`, with `unit: "week"` only, required), `onMiss?` (`report`/`clamp`, default `report`) |
| `weekday` | `weekday` (index into the calendar's weekdays), `n` (int, non-zero) |
| `at` | `month` (month id), `day` (int ≥ 1) |

The exact result of each operation is defined in [Calendars](../../requirements/time-differences.md).

## PointRef

```json
{ "event": "<uuid>", "point": "start", "part": "mid" }
```

`point` is `start` or `end`. `part` is `start`, `mid` or `end`.

## Calendar

A project can have several calendars. Each is a view onto the same instants, counting the mean solar days of the world it is kept on (`body`, or the satellite's parent for a lunar calendar without one): `epoch` is the instant its local day 0, the first day of year `epochYear`, starts. Their arithmetic, and which fields each kind needs, is in [Calendars](../calendars/definition.md).

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string | |
| `kind` | `solar` \| `lunar` \| `lunisolar` | |
| `intercalation` | `rules` \| `mean` | Explicit leap rules, or structure derived from its year and month. |
| `body` | uuid? | A body orbiting a star, whose orbital period is the year. Solar and lunisolar calendars need one. |
| `satellite` | uuid? | A body orbiting `body` (or a body that orbits a star), whose synodic period is the month. Lunar and lunisolar calendars need one; solar ones have none. |
| `align` | `cycles` \| `manual`? | Mean only. Default `cycles`. |
| `phaseNano` | int? | With `align: manual` only; 0 to 10⁹ − 1. Default 0. |
| `epoch` | int | An instant. |
| `epochYear` | int | Astronomical. |
| `epochWeekday` | int | The weekday of local day 0. |
| `yearNumbering` | `{ kind: "astronomical" }` \| `{ kind: "era", before, after }` \| `{ kind: "eras", boundaries: { name, event, firstYear? }[], before? }` | Display and input only. |
| `range` | `{ minYear, maxYear }` | Display and input only. |
| `months` | `{ id, name, length?, intercalary?, leap?, attach? }`[] | |
| `leapMonth` | uuid? | Solar mean only: the month that takes the extra days. |
| `yearStart` | `onOrAfter` \| `nearest` \| `onOrBefore`? | Lunisolar mean only. Default `onOrAfter`. |
| `weekdays` | string[] | The first one starts the week. |
| `leapRules` | `{ every, offset, month, days }`[] | Empty with `mean` intercalation. |

A month's `id` is a permanent UUID, unique within its calendar and never reused. Leap rules, `leapMonth` and `at` operations name months by id, so renaming or reordering months never breaks them, and a keep-labels edit can match months across the edit.

## Event

Named entity.

| Field | Type | Notes |
| --- | --- | --- |
| `kind` | `general` \| `birth` \| `death` | |
| `start`, `end` | TimePoint | |
| `category` | string? | The user-defined type. Named `category` to avoid clashing with the header's `type`. |
| `description` | string | |
| `tags` | string[] | |
| `participants` | Participant[] | |
| `places` | uuid[] | |
| `subject` | uuid? | The person, for birth and death events. |
| `recurrence` | `{ rule: uuid, index?: int }`? | Set when this event is a materialized instance. No `index` while its override is detached. |

## Recurrence

| Field | Type |
| --- | --- |
| `template` | event fields without `participants`, `start` and `end` |
| `calendar` | uuid \| null: the calendar its period and time differences use; null when they use only days |
| `start` | TimePoint (exact): the first day of period 0 |
| `period` | `{ every: int ≥ 1, unit }` |
| `selector` | TimeDifference |
| `duration` | TimeDifference |
| `end` | `{ type: "none" }` \| `{ type: "count", count }` \| `{ type: "timePoint", point: TimePoint }` |
| `missing` | `skip` \| `fallBack` |
| `overrides` | map of index → override |
| `detached` | override[]? | Overrides with no index, in ascending `expected`; omitted when empty. |

Each override is one of:

- `{ status: "cancelled", expected }`
- `{ status: "edited", expected, patch: { …event fields } }`
- `{ status: "materialized", expected, event: uuid }`

A materialized instance is a real event file, so it can be bound and take participants.

## Binding

| Field | Type |
| --- | --- |
| `anchor`, `dependent` | PointRef |
| `calendar` | uuid \| null: the calendar `min` and `max` use; null when they use only days |
| `min`, `max` | TimeDifference \| null (null = unbounded) |
| `mode` | `warn` \| `move` |
