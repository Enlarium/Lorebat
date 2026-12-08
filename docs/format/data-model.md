# Data Model: Entities and Objects

This document explains how a Lorebat project's data is structured. The JSON Schemas in [`schemas/`](../../schemas/) implement it, and the [Project Format specification](./specification.md) is the normative definition that any client must follow. The [Timeline System design spec](../design/timeline-system.md) gives the behaviour behind each field.

- **Entities** are persistent and identified. Each is one JSON file with a UUID. Entities can be referenced by other entities but never contained by them.
- **Objects** are embedded values inside entities. They have no UUID and cannot be referenced on their own.

## Project folder

```
<project>/
  project.json
  timeline.json
  wiki.json
  settings.json
  view.json
  calendars/<uuid>.json
  events/<uuid>.json
  people/<uuid>.json
  relationships/<uuid>.json
  places/<uuid>.json
  articles/<uuid>.json      + articles/<uuid>.md (body)
  recurrences/<uuid>.json
  bindings/<uuid>.json
  warnings/<uuid>.json
  filters/<uuid>.json
  organizations/<uuid>.json
  states/<uuid>.json
  languages/<uuid>.json
```

- The five **root entities** (project, timeline, wiki, settings and view) sit at the root under fixed names. Each exists exactly once *per project*; none is global to the editor, which can have many projects open at once. Every other entity lives in its type's subfolder as `<uuid>.json`.
- On load, a file's folder must match its header `type`. A mismatch raises an undismissable warning.
- Files are pretty-printed with a fixed key order: the header first, then fields in schema order.

## Common

### Header

Every entity file starts with the same three fields:

```json
{
  "uuid": "6f1c…",
  "type": "person",
  "version": { "major": 0, "minor": 0, "patch": 1 }
}
```

- `type` is one of: `project`, `timeline`, `wiki`, `settings`, `view`, `calendar`, `event`, `person`, `relationship`, `place`, `article`, `recurrence`, `binding`, `warning`, `filter`, `organization`, `state`, `language`.
- `version` is the schema version this file was written against. Migrations run per file, so a project can hold files at mixed versions while it is being upgraded.

### Named entities

Person, place, event, organization, state and language also have:

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string | Display name. The source of truth, also for the title of the entity's article, which has no title of its own. |
| `aliases` | string[] | Alternative names, used in search. |
| `article` | uuid? | The backing article, if any. |

### References

- References are bare UUID strings.
- Two-way links are stored on both sides and checked on load. A mismatch raises an undismissable warning (broken reference).
  - article `subject` ↔ entity `article`
  - person `birth`/`death` ↔ event `subject`
- A relationship's `start` and `end` bounds point one way only. One event can bound many relationships (a wedding ends a betrothal and starts a marriage), so the engine derives the event → relationships index on load instead of storing it.

## Objects

### TimePoint

Uses `state` as its discriminator:

```json
{ "state": "exact", "day": 48211 }
{ "state": "indeterminate", "dir": "past" }
{ "state": "bounded", "start": <Endpoint>, "end": <Endpoint> }
{ "state": "unknown" }
```

- An **Endpoint** is an exact or indeterminate TimePoint.
- Days are integers on the project's single day count, independent of any calendar.
- Approximate entry is not stored, since it is a way of entering a bounded point. The editor MAY show a bounded point as "midpoint ± radius" again when its span is symmetric in one calendar unit; otherwise it shows the range. See the [decision](../decisions.md#approximate-entry-metadata).

### TimeDifference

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
| `shift` | `n` (int), `unit` (`day`/`week`/`month`/`year`) |
| `toStart`, `toEnd` | `unit` (`week`/`month`/`year`) |
| `nth` | `n` (int, non-zero, negative counts from the end), `unit` (`day`/`weekday`/`week`/`month`), `weekday` (with `unit: "weekday"` only), `within?` (`month`/`year`, default `month`; `year` with `unit: "month"`), `fit` (`full`/`partial`, with `unit: "week"` only, required), `onMiss?` (`report`/`clamp`, default `report`) |
| `weekday` | `weekday` (index into the calendar's weekdays), `n` (int, non-zero) |
| `at` | `month` (month id), `day` (int ≥ 1) |

The exact result of each operation is defined in [Calendars](./calendars.md#time-differences).

### PointRef

```json
{ "event": "<uuid>", "point": "start", "part": "mid" }
```

`point` is `start` or `end`. `part` is `start`, `mid` or `end`.

### Participant

```json
{ "entity": "<uuid>", "role": "parent" }
```

`role` is optional free text. The entity may be a person, organization, state, language or generic article.

### ParentLink

```json
{ "place": "<uuid>" }
```

It is an object rather than a bare UUID so that a time span can be added later.

### Bound

```json
{ "event": "<uuid>", "point": "end" }
```

One edge of a relationship's span: the `start` or `end` time point of an event. It has no `part`, because a bounded point is compared as a whole, with maybe results.

Why a Bound rather than a TimePoint or a bare event UUID:

- **Not a TimePoint.** Storing a date on the relationship would duplicate the event's date, and the two would drift when the event moves. One event can also bound several relationships, such as a wedding that ends a betrothal and starts a marriage, so pointing at the event keeps one source of truth. The event also records *what* happened (a divorce, not just a date) and already supports bindings, filters, uncertainty and the unknowns list.
- **Not a bare UUID.** Events are spans, so a reference to one doesn't say which day the edge falls on. A fixed rule (start bounds use the event's end, end bounds use its start) fits a multi-day wedding but not a months-long divorce, where the marriage lasts until the divorce is final. `point` covers both without forcing the user to split events.
- **Room to grow.** Like ParentLink, it is an object so that fields (such as `part`) can be added later without a migration.

The editor fills in `point` by default (the event's end for a start bound, its start for an end bound), so the user rarely has to set it.

### FilterExpr

A tree with one key per node:

```json
{ "and": [ { "participant": "<uuid>" }, { "not": { "tag": "minor" } } ] }
```

- **Operators:** `and` and `or` take arrays; `not` takes a single expression.
- **Leaves:** `participant`, `place` (includes descendants), `category`, `tag`, or `filter` (a saved filter's uuid).

## Entities

### Project (root, `project.json`)

The central entity. Its presence at a folder's root, carrying the format marker, is what makes the folder a project. It points to the project's other root entities.

| Field | Type | Notes |
| --- | --- | --- |
| `format` | `"lorebat"` | Format marker. `project.json` is a common file name, so this is what identifies a Lorebat project. |
| `name` | string | |
| `description` | string | |
| `timeline` | uuid | |
| `wiki` | uuid | |
| `settings` | uuid | |
| `view` | uuid | |

### Timeline (root, `timeline.json`)

Model data only: the project's calendars, the span of its exact days, and the astronomical cycles calendars follow. No calendar is primary; see [Calendars](./calendars.md#timeline-and-calendars).

| Field | Type | Notes |
| --- | --- | --- |
| `calendars` | uuid[] | Every calendar of the project, for display, input and arithmetic. |
| `span` | `{ minDay, maxDay }` | The exact days. Earlier is indeterminate past, later indeterminate future. Both between −2³¹ + 1 and 2³¹ − 2. |
| `cycles` | Cycle[] | Solar years and lunar months that mean calendars follow and rules calendars measure drift against. |

A Cycle is `{ id, name, kind, lengthNano, epochDay, epochNano }`. `id` is a permanent UUID, so renaming a cycle never breaks the calendars that follow it. `kind` is `solar` or `lunar`. The length and the epoch's fraction of a day are stored in billionths of a day, since the format stores only integers: 365.2422 days is `lengthNano: 365242200000`.

### Settings (root, `settings.json`)

The user's settings for this project. They apply to this project only; another open project has its own.

| Field | Type | Notes |
| --- | --- | --- |
| `defaultDeathState` | `"future"` \| `"unknown"` | The death state given to new people. |
| `chainLimit` | int ≥ 1 | Maximum binding chain length. |
| `snap` | bool | Cursors and dragged points snap to markers. |
| `locked` | bool | Strands scroll and zoom together. |

### View (root, `view.json`)

The saved view state shared by every viewport. Changing it doesn't enter undo history, but it is saved.

| Field | Type | Notes |
| --- | --- | --- |
| `cursors.current` | int | Day. Always exact. |
| `cursors.inspection` | int \| null | Day, or null when there is no inspection cursor. |
| `globalFilter` | FilterExpr \| null | |
| `strands` | `{ filter: FilterExpr \| null }`[] | 1–4, in display order. |

Purely transient presentation state (zoom, scroll, selection) is not stored here, and editor-wide preferences that are not about a project are never stored in a project.

### Wiki (root, `wiki.json`)

| Field | Type | Notes |
| --- | --- | --- |
| `home` | uuid (article) | The page the wiki opens on. A new project creates it. |
| `header` | uuid? (article) | Its body is shown above every article. |
| `sidebar` | uuid? (article) | Its body is shown beside every article, usually as navigation links. |

All three are ordinary articles, normally generic ones. The [Wiki design spec](../design/wiki.md#page-anatomy) describes how they are shown.

### Calendar

A project can have several calendars. Each is a view onto the same day count: `epochDay` is the day number on which year `epochYear` starts. Their arithmetic, and which fields each kind needs, is in [Calendars](./calendars.md#definition-and-validity).

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string | |
| `kind` | `solar` \| `lunar` \| `lunisolar` | |
| `intercalation` | `rules` \| `mean` | Explicit leap rules, or structure derived from the cycles. |
| `solarCycle`, `lunarCycle` | uuid? | Cycle ids from the timeline. |
| `align` | `cycles` \| `manual`? | Mean only. Default `cycles`. |
| `phaseNano` | int? | With `align: manual` only; 0 to 10⁹ − 1. Default 0. |
| `epochDay` | int | |
| `epochYear` | int | Astronomical. |
| `epochWeekday` | int | The weekday of `epochDay`. |
| `yearNumbering` | `{ kind: "astronomical" }` \| `{ kind: "era", before, after }` \| `{ kind: "eras", boundaries: { name, event, firstYear? }[], before? }` | Display and input only. |
| `range` | `{ minYear, maxYear }` | Display and input only. |
| `months` | `{ id, name, length?, intercalary?, leap?, attach? }`[] | |
| `leapMonth` | uuid? | Solar mean only: the month that takes the extra days. |
| `yearStart` | `onOrAfter` \| `nearest` \| `onOrBefore`? | Lunisolar mean only. Default `onOrAfter`. |
| `weekdays` | string[] | The first one starts the week. |
| `leapRules` | `{ every, offset, month, days }`[] | Empty with `mean` intercalation. |

A month's `id` is a permanent UUID, unique within its calendar and never reused. Leap rules, `leapMonth` and `at` operations name months by id, so renaming or reordering months never breaks them, and a keep-labels edit can match months across the edit.

### Event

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

### Person

Named entity.

| Field | Type |
| --- | --- |
| `birth` | uuid (event) |
| `death` | uuid (event) |
| `notes` | string |

- Weddings, divorces, adoptions and similar events are `general` events, usually with a `category`. What makes them relationship transitions is the relationships that point at them.

### Relationship

A state that holds between participants over a span, such as dating, betrothed, married or parent of. Events bound it; they are not part of it.

| Field | Type | Notes |
| --- | --- | --- |
| `kind` | `dating` \| `betrothed` \| `married` \| `parent` \| `general` | |
| `customKind` | string | Only for `general`, where it is required. |
| `participants` | Participant[] (at least 2) | Roles are fixed per kind; see the spec. |
| `start` | Bound \| null | null means the start is unknown. |
| `end` | Bound \| null | null means no explicit end: ongoing, or ended by a death if the kind ends on death. |
| `endsOnDeath` | bool | Only for `general`, where it is required. Built-in kinds take it from the kind table. |
| `nature` | `biological` \| `adoptive` \| `other` | Only for `parent`, where it is required. |
| `notes` | string | |

- All time information lives in the bounding events.
- Parentage is pairwise: a child with two parents has two `parent` relationships.

### Place

Named entity.

| Field | Type |
| --- | --- |
| `parents` | ParentLink[] |

The parent graph has no loops. A future map adds an optional position object here, and no Map or Location entity exists yet.

### Article

An article either has a subject or stands for a generic entity, such as an object, a species or a philosophy.

| Field | Type | Notes |
| --- | --- | --- |
| `title` | string? | Generic articles only, where it is required. An article with a subject shows its subject's `name`. |
| `aliases` | string[]? | Generic articles only. Alternative titles, used in search. |
| `subject` | uuid? | One person, place, event, organization, state or language. |

- The body is a sibling file, `articles/<uuid>.md`, so diffs stay clean. It is [GitHub Flavored Markdown without raw HTML](./specification.md#markdown-dialect).
- Links to other entities are written as `[[<uuid>]]` or `[[<uuid>|<label>]]` ([entity links](./specification.md#entity-links)). They are parsed from the body and not stored.
- A generic article can be an event or relationship participant, as people and the reserved types can.

### Recurrence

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
| `detached` | override[]? | Overrides with no index, in ascending `expectedDay`; omitted when empty. |

Each override is one of:

- `{ status: "cancelled", expectedDay }`
- `{ status: "edited", expectedDay, patch: { …event fields } }`
- `{ status: "materialized", expectedDay, event: uuid }`

A materialized instance is a real event file, so it can be bound and take participants.

### Binding

| Field | Type |
| --- | --- |
| `anchor`, `dependent` | PointRef |
| `calendar` | uuid \| null: the calendar `min` and `max` use; null when they use only days |
| `min`, `max` | TimeDifference \| null (null = unbounded) |
| `mode` | `warn` \| `move` |

### Warning

| Field | Type | Notes |
| --- | --- | --- |
| `rule` | string | The id of the check that raised it. |
| `subjects` | uuid[] | Sorted. |
| `dismissed` | bool | |

A warning's identity is `rule` plus `subjects`, so re-evaluation finds and updates the same warning. The enforcement level comes from the rule, not the warning. [Checks](./checks.md) defines each rule's condition and subjects.

### Filter (saved)

| Field | Type |
| --- | --- |
| `name` | string |
| `expr` | FilterExpr |

### Organization, State, Language (reserved)

Named entities with no other fields yet. They exist so that articles, participants and links can point at them now.

## Resolved proposals

Recorded in the [decision log](../decisions.md):

- [Category and tag registries](../decisions.md#category-and-tag-registries): none for the MVP; the lists stay derived from events. A later version may add one root `taxonomy.json` for colours and order.
- [Approximate-entry metadata](../decisions.md#approximate-entry-metadata): not stored.
- [Entity link syntax](../decisions.md#entity-link-syntax): `[[<uuid>|<label>]]` in bodies.
- [Article titles](../decisions.md#article-titles): only generic articles have a `title` and `aliases`.
