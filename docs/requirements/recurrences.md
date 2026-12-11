# Recurring events

Recurrence expansion is normative, part of the [project format](../format/README.md). Not implemented: recurrences load, materialized instances show as ordinary events, and nothing expands a rule.

## Behaviour

A recurring event is a rule that generates instances on demand, for the visible window only. Each instance is defined from the start of its period, so dates don't drift.

```json
{
  "template": { "...event fields except participants...": "" },
  "start": "<exact time point>",
  "period": { "every": 1, "unit": "year" },
  "calendar": "<UUID>",
  "selector": ["nth(5, month, year)", "at(<month id>, 12)"],
  "duration": ["shift(2, day)"],
  "end": { "type": "count | timePoint | none", "value": "..." },
  "missing": "skip | fallBack",
  "overrides": {
    "7":  { "status": "cancelled", "expected": 4132512000 },
    "12": { "status": "edited", "expected": 4165430400, "event": {} },
    "15": { "status": "materialized", "expected": 4260038400, "event": {} }
  }
}
```

- **Instance k** = start of period k, counted from the period that begins on `start`, then `selector` applied, in the recurrence's `calendar`. Its end is its start with `duration` applied.
- **Missing instances** (a selector with no match in a period) are skipped or fall back to the last real match. Either way the index is used up, so numbering stays stable.
- **Overrides** are keyed by index: cancelled, edited or materialized. Each stores the day it expected. After a rule edit, each override follows the instance that still starts on that day. One with no such instance is **detached**: it moves to a separate list, keeps its content, and raises a dismissable warning until the user reattaches or deletes it. A detached materialized instance stays on the timeline as an ordinary event.
- **Materialization.** An instance must be materialized (turned into an override) before it can be bound to or take participants. The rule's template carries no participants.
- Selectors and durations are [time differences](./time-differences.md), with the same issues.

## Expansion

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

## Commands

`recurrence.materialize`, `recurrence.reattachOverride` and `recurrence.deleteDetached`. A materialized instance can't be deleted yet.
