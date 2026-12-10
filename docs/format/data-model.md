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
  bodies/<uuid>.json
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

- `type` is one of: `project`, `timeline`, `wiki`, `settings`, `view`, `calendar`, `event`, `person`, `relationship`, `place`, `article`, `recurrence`, `binding`, `warning`, `filter`, `organization`, `state`, `language`, `body`.
- `version` is the schema version this file was written against. Migrations run per file, so a project can hold files at mixed versions while it is being upgraded.

### Named entities

Person, place, event, organization, state, language and body also have:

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
{ "state": "exact", "t": 4165430400 }
{ "state": "indeterminate", "dir": "past" }
{ "state": "bounded", "start": <Endpoint>, "end": <Endpoint> }
{ "state": "unknown" }
```

- An **Endpoint** is an exact or indeterminate TimePoint.
- `t` is an **instant**: whole SI seconds from t = 0, the same on every world and independent of any calendar. Calendars count their own world's days over it ([Calendars](./calendars.md#timeline-and-calendars)).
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
| `shift` | `n` (int), `unit` (`second`/`minute`/`hour`/`day`/`week`/`month`/`year`). Seconds, minutes and hours are SI; a day is the calendar's local day, or 86 400 s without a calendar. |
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

### Quantity and Decimal

```json
{ "m": 1989, "e": 27, "unit": "kg" }
{ "m": 167, "e": -4 }
```

Exact decimals m × 10^e, read back as typed. A Quantity has a unit from its dimension's list; a Decimal has none. The units, their SI factors and the ranges are in the [specification](./specification.md#quantities).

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

Model data only: the project's calendars and the span of its exact instants. No calendar is primary, and there is no home world: each calendar counts the days of the body it is kept on. See [Calendars](./calendars.md#timeline-and-calendars).

| Field | Type | Notes |
| --- | --- | --- |
| `calendars` | uuid[] | Every calendar of the project, for display, input and arithmetic. |
| `span` | `{ min, max }` | The exact instants, in seconds. Earlier is indeterminate past, later indeterminate future. Both between −(2⁵³ − 2) and 2⁵³ − 2. |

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
| `cursors.current` | int | An instant. Always exact. |
| `cursors.inspection` | int \| null | An instant, or null when there is no inspection cursor. |
| `display` | `{ timeline, astronomy }` | Each view's display calendar: a calendar uuid, or null for the counter, time since t = 0 in SI units. One that names no calendar of the timeline shows the counter. Deleting a calendar resets the views showing it to null. |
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

A project can have several calendars. Each is a view onto the same instants, counting the mean solar days of the world it is kept on (`body`, or the satellite's parent for a lunar calendar without one): `epoch` is the instant its local day 0, the first day of year `epochYear`, starts. Their arithmetic, and which fields each kind needs, is in [Calendars](./calendars.md#definition-and-validity).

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
| `subject` | uuid? | One person, place, event, organization, state, language or body. |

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
| `detached` | override[]? | Overrides with no index, in ascending `expected`; omitted when empty. |

Each override is one of:

- `{ status: "cancelled", expected }`
- `{ status: "edited", expected, patch: { …event fields } }`
- `{ status: "materialized", expected, event: uuid }`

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

### Body

Named entity. An astronomical body, following the [Astronomy module spec](../Astronomy%20module%20spec.md). Each system is a tree of bodies around one **central body**, whose `parent` is null. A body stores what the user pinned and the template's defaults; everything else (periods, distances, day lengths, temperatures) is derived for display ([Astronomy](../design/astronomy.md)). A body's satellites are derived from the `parent` of the others, never stored.

| Field | Type | Notes |
| --- | --- | --- |
| `class` | `star` \| `remnant` \| `giant` \| `terrestrial` \| `minor` \| `belt` | Decides which of the fields below the body may have; the schema allows only its class's. |
| `subtype` | string? | Remnant: `whiteDwarf`, `neutronStar`, `blackHole`. Giant: `gasGiant`, `iceGiant`, `brownDwarf`. Minor: `asteroid`, `comet`, `smallMoon`. Belt: `belt`, `ring`. |
| `parent` | uuid \| null | Null for a central body, which has no `orbit` and may not be a belt. |
| `origin` | `native` \| `captured` \| `impact` \| `accreted` \| `artificial`? | Formation origin. Absent: native. |
| `handwave` | bool? | Physical warnings and hints are not shown for it; errors are. |
| `age` | Quantity? | Central body only: the system's age, a time. |
| `bulk` | Group? | `mass`, `radius`, `luminosity`, `temperature`, `spectralType`, `density`, `gravity`, `escapeVelocity`, `coreMassFraction`, `waterFraction`, as the class has them. |
| `orbit` | Group? | Required unless central: `semiMajorAxis`, `period`, `eccentricity`, `periapsis`, `apoapsis` (any valid pair), then `inclination`, `ascendingNode`, `periapsisArgument`, `meanAnomaly` (degrees) and `epoch`, the instant they hold at (default 0), which is also the spin's. A moon's inclination is from its parent's equator. |
| `spin` | Group? | `mode` (`free`, `locked` or `resonant` with a `resonance` `{ p, q }`), `period` (sidereal) or `solarDay`, `slowBranch`, `axialTilt` (degrees; above 90° is retrograde), `tiltDirection` and `primeMeridian` (degrees, 0 when absent). |
| `climate` | Group? | Terrestrial: `opticalDepth`, `surfaceTemperature`, `warming` (ΔT) and `greenhouseFactor`. |
| `atmosphere` | Atmosphere? | |
| `albedo`, `oceanCoverage`, `inertiaFactor`, `tidalResponse` | Decimal? | Bond albedo, ocean share, k = I / m r², k₂/Q. |
| `magneticField`, `internalHeat`, `coreMass` | Quantity? | |
| `metallicity`, `variability`, `activityCycle` | Decimal? / object? | Stars: [Fe/H] in dex, brightness variation, and an activity cycle's `period` and `amplitude`. |
| `coolingAge`, `blackHoleSpin`, `accretion` | | Remnants: a white dwarf's cooling age; a black hole's spin a\* and accretion `rate` and `efficiency`. |
| `material`, `axes`, `member` | | Minor bodies: `comet`, `carbonaceous`, `stony` or `metallic`; the semi-axes `{ a, b, c }`; the belt it belongs to. |
| `belt` | Belt? | Belts: `innerRadius`, `outerRadius`, `mass`, `composition` (`ice`, `rock`, `carbonaceous`, `metal`, `mixed`), `thickness`, `inclination`. |
| `traits` | object? | User-set traits, each a boolean: `habitable`, `volcanic`, `pulsar`, `flareStar`, `differentiated`, as the class allows. |
| `appearance`, `notes`, `features` | string? | Words. |

A **Group** holds Quantities and Decimals by field, and `pinned`, the fields the user gave, oldest first; any other field it holds is a default. The fields in `pinned` and the defaults together form at most one of the group's valid input sets ([Solving model](../Astronomy%20module%20spec.md#solving-model)); a client that finds more drops defaults first, then the oldest pins.

An **Atmosphere** has a `pressure` (the surface pressure) and optionally `gases`: a list of `{ gas, fraction, molarMass? }`, where `fraction` is the share by volume (0 to 1) and `gas` is one of `N2`, `O2`, `Ar`, `CO2`, `H2O`, `CH4`, `H2`, `He`, `Ne`, `Kr`, `Xe`, `CO`, `SO2`, `NH3`, `O3`, `N2O`, `H2S` and `NO2`, or any other name with its `molarMass` (g/mol).

The parent graph has no loops (`body.cycle`). A project may hold several systems, one per central body; the tab shows one at a time.

### Organization, State, Language (reserved)

Named entities with no other fields yet. They exist so that articles, participants and links can point at them now.

## Resolved proposals

Recorded in the [decision log](../decisions.md):

- [Category and tag registries](../decisions.md#category-and-tag-registries): none for the MVP; the lists stay derived from events. A later version may add one root `taxonomy.json` for colours and order.
- [Approximate-entry metadata](../decisions.md#approximate-entry-metadata): not stored.
- [Entity link syntax](../decisions.md#entity-link-syntax): `[[<uuid>|<label>]]` in bodies.
- [Article titles](../decisions.md#article-titles): only generic articles have a `title` and `aliases`.
