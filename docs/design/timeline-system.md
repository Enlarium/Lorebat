# Timeline System — Design Spec

Dec 5, 2026 · @Xav

## Overview

The system is a worldbuilding and writing editor. It tracks people, places, things, events and relationships on one chronological timeline per project, and checks them for consistency. This spec defines the timeline's data model; display and editing are deferred to their own discussions.

- **Projects:** many can be open and edited at once, from any location. Each is fully self-contained, stored as a collection of JSON files, and shares nothing with other projects.
- **One timeline per project,** with one or more calendars over a single day count, and many families and people.
- **Chronological order only.** Narrative order (chapters, flashbacks, reveals) is out of scope.
- **Three viewports:**
  - **Timeline:** events and time points across the calendar.
  - **Family tree:** relationships as they stand at the cursor's date, linking to the timeline and wiki viewports.
  - **Wiki:** searchable articles about people, places and things ([Wiki design spec](./wiki.md)).
- **Current day** is global to the project and easily changed from every viewport.

## Calendar

The timeline owns time; calendars only name it. Every exact moment is stored as an **instant**, a whole number of SI seconds from t = 0 that belongs to no world and no calendar, and the timeline's `span` (`min` to `max`) holds every exact instant: beyond it lie past and future indeterminate. A project defines one or more custom calendars, each counting the days of the world it is kept on over those same instants, and none is primary. Calendar dates (year, month, day, and a local time of day) are computed only for display and input. Without a calendar, an instant is shown on the **counter**, as time since t = 0 in SI units. The exact arithmetic is normative and lives in [Calendars](../format/calendars.md).

### Definition

```json
{
  "name": "Reckoning",
  "kind": "solar",
  "intercalation": "rules",
  "epoch": 0,
  "epochYear": 0,
  "epochWeekday": 0,
  "yearNumbering": { "kind": "astronomical" },
  "range": { "minYear": -5000, "maxYear": 5000 },
  "months": [
    { "id": "<UUID>", "name": "Frostmonth", "length": 30 },
    { "id": "<UUID>", "name": "Midwinter", "length": 0, "intercalary": true }
  ],
  "weekdays": ["Moonday", "..."],
  "leapRules": [
    { "every": 4,   "offset": 0, "month": "<Midwinter's id>", "days": 1 },
    { "every": 100, "offset": 0, "month": "<Midwinter's id>", "days": -1 },
    { "every": 400, "offset": 0, "month": "<Midwinter's id>", "days": 1 }
  ]
}
```

### Rules

- **Kinds.** A calendar is solar, lunar or lunisolar. Its structure comes either from explicit leap rules (`rules`) or from the mean lengths of the year and month it follows (`mean`): the orbital period of a body orbiting a star and the synodic period of its satellite.
- **Simple and consistent.** Calendars are proleptic: the same rules apply across the whole timeline, with no historical switchovers. A calendar's `range` limits only its own display and input.
- **Years** are stored with astronomical numbering: year 0 exists and years can be negative. `yearNumbering` can show them instead as two eras (BC and AD) or as named eras that begin at events.
- **Leap rules add up.** Every rule matching a year adds its days to its target month. Nested Gregorian-style cycles need no special cases.
- **Months have ids.** Everything that refers to a month uses its permanent id, so months can be renamed or reordered freely.
- **Intercalary days** (outside any regular month) are a month flagged `intercalary`, attached to the month before or after it for month arithmetic. A month flagged `leap` exists only in the years that give it days.
- **Weeks run continuously from the epoch,** including through intercalary days. `epochWeekday` is the weekday of the day that starts at `epoch`.
- **Conversion.** On load, build a table of the day each year starts on. A day converts to a date by binary search over that table, then a walk through the months.

### Editing a calendar after data exists

When a calendar edit is saved, the user chooses:

- **Keep moments:** instants are unchanged, so some dates show new labels.
- **Keep labels:** every exact point's instant is rewritten so it keeps its old year, month, day and local time.

Bindings and recurrences store rules rather than results, so they re-evaluate correctly under either choice. Shrinking the timeline's span so existing exact points fall outside it is converted to indeterminate after confirmation. Shrinking a calendar's range never needs confirmation.

## Time points

Every time point has one of four stored states. Approximate is not a separate state: it is another way of entering a bounded point.

| State | Stored value | Meaning | Can be bound |
| --- | --- | --- | --- |
| Exact | One instant | A single moment | Yes |
| Indeterminate | `past` or `future` | Outside the timeline's span in that direction (eternal or out of scope) | Yes |
| Bounded | Start and end points, each exact or indeterminate | Somewhere within the span, inclusive | Yes, by start, middle or end |
| Unknown | Nothing | A placeholder to be replaced | No |

### Bounded points

- **Inner points.** A bounded point has three: start, middle and end. The middle is (start + end) / 2, rounded down. A bounded point with an indeterminate endpoint has no middle.
- **Endpoints** may be exact or indeterminate. (Approximate is itself a form of bounded, so it cannot be an endpoint.) A future-indeterminate start or a past-indeterminate end is invalid.
- **Approximate entry.** The user gives a midpoint and a radius in calendar units (within the year, month or week). The span runs from the midpoint shifted back by the radius to the midpoint shifted forward by it. It is symmetric in calendar units even when that is not symmetric in days.
- **Exact points as bounded.** For comparisons, an exact point's start, middle and end are all its value.

### Ordering and comparisons

Indeterminate values sort outside the range: past before every day, future after every day. A comparison between points whose possible spans overlap gives **maybe**. A maybe raises no warning unless a binding is involved.

### Display values

Time points show an absolute value on the left and a value relative to the reference cursor on the right.

- **Absolute:** the date in the view's display calendar, or the counter when it has none. Indeterminate points display as **Past** or **Future**.
- **Relative:** a calendar-based difference such as "3y 2m 5d ago": whole years by the age rule, then whole months, then days. Any point after the reference cursor displays as **Future**, even if its absolute value is known.
- **Bounded** points show their range in both columns.

### Age

Age counts the years of the calendar the view shows, so it can differ between calendars, and increases on the birth date's anniversary in each year. If that date doesn't exist in a year (a leap day, for example), it falls on the last real day before it. With a bounded birth, age is shown as a range such as "23–24".

## Events

An event is a span defined by two time points, start and end. When both are the same, the event collapses to a single point and displays one value.

### Attributes

All attributes are user-defined.

- **Participants:** links to existing people or generic entities. Adding a participant who doesn't exist creates a stub person when the event is committed, after the user confirms.
- **Locations:** links to places. Filtering by a place includes every place within it, at any depth: if A is in B and B is in C, filtering for C gives A, B and C. Typing a new place name creates a stub place when the event is committed, after the user confirms.
- **Type:** a user-defined category.
- **Description:** free text.
- **Tags:** flags. Filters combine with AND (&), OR (|) and NOT (\~).

Events can be filtered by participants, locations, types and tags. Every event appears on the timeline unless hidden by a filter.

### Validity

- An event's start cannot be future-indeterminate, and its end cannot be past-indeterminate.
- The start's inner start must be on or before the end's inner start.
- The start's inner end must be on or before the end's inner end.
- An exact point's inner start and end are both its value.

Invalid events are allowed but raise an undismissable warning.

### Births and deaths

- Every person has exactly one birth event and one death event, created automatically.
- They carry the same data as any other event and can use any time point state.
- **Defaults:** birth is unknown; death is future-indeterminate. A project setting (`settings.defaultDeathState`) can make unknown the default for death instead.
- **Deleting** a birth or death sets it to unknown.
- **Creating** a birth or death manually requires a person, creating one if necessary. If that person already has one, the user is prompted to cancel or replace it.

### Relationships

A relationship is a **state** that holds between two or more participants over a span: dating, betrothed, married, parent of. **Events** bound it, and are ordinary timeline events such as a wedding, divorce, birth, death or adoption. One event can bound many relationships: a wedding ends a betrothal and starts a marriage, and a birth starts one parent relationship per parent.

#### Kinds

| Kind | Roles | Participants | Ends on death | Default start | Typical end |
| --- | --- | --- | --- | --- | --- |
| Dating | `partner` | 2 or more | Yes | New "Began dating" event | Breakup |
| Betrothed | `partner` | 2 or more | Yes | New "Betrothal" event | Wedding, broken engagement |
| Married | `spouse` | 2 or more | Yes | New "Wedding" event | Divorce, annulment |
| Parent | `parent`, `child` | Exactly one of each | No | The child's birth (biological), or a new "Adoption" event | Rare (disownment) |
| General | Free text | 2 or more | Set per relationship | New event | — |

- **Parentage is pairwise.** A child with two parents has two parent relationships, so biological and adoptive parents can sit side by side. A parent relationship's nature is biological, adoptive or other.
- **Creating** a relationship creates its start event with an unknown time and the kind's default category, as a new person gets a birth event. A biological parent relationship uses the child's existing birth event instead.
- A person can have any number of relationships; there is no "already exists" check. Social rules, such as overlapping marriages, are left to the user rather than enforced by the program.

#### Bounds

- A relationship's **start** and **end** each name an event and which of its points (start or end) is the edge. By default a relationship starts at its start event's end (married once the wedding is over) and ends at its end event's start.
- **Why bounds point at events.** The date lives only in the event, so moving a wedding moves the marriage, and one event can bound several relationships. Naming the event's start or end matters because events are spans: a marriage ends when a months-long divorce is final, not when it is filed. The full reasoning is under Bound in the [data model](../format/data-model.md).
- **Unknown start:** a relationship with no start bound is not placed in time and appears in the unknowns list.
- **No end bound** means the relationship is ongoing, unless a death ends it.
- **Death ends a relationship implicitly** if its kind ends on death. Its effective end is the earliest of its end bound and its participants' deaths. The engine reports which one applied, so a marriage can show "widowed" rather than "divorced".
- **Sequences** such as dating → betrothed → married need no extra link; the shared event (proposal, wedding) is the hand-off.
- **Deleting an event** that bounds relationships clears those bounds after confirmation, listing the relationships affected, just as deleting a birth sets it to unknown.
- **Links** are stored only on the relationship. The engine derives each event's relationships on load. A relationship's participants count as participants of its bounding events for filters and lifetime checks, without being copied into the events.

#### At a date

Whether a relationship holds on a given day is **yes**, **no** or **maybe**, using the ordering of time points: no before the start, no from the effective end onward, maybe where either bound's span overlaps the day. The family tree shows relationships as they stand at the active cursor; how maybe relationships are drawn is left to the family tree discussion.

### Unknown points

An event with an unknown start or end is not displayed on the timeline. It appears instead in the unknowns list, alongside the active warnings.

## Time differences

A time difference is an ordered list of operations applied to a starting day, in one named calendar. Bindings, recurring events, approximate radii and relative display all use this one mechanism. The exact result of every operation is defined in [Calendars](../format/calendars.md#time-differences).

### Operations

| Operation | Meaning | Example |
| --- | --- | --- |
| `shift(n, unit)` | Move by n seconds, minutes, hours, days, weeks, months or years; negative is earlier | +3 months |
| `toStart(unit)` / `toEnd(unit)` | First or last day of the current week, month or year | Start of the month |
| `nth(n, unit, within, fit)` | The nth day, weekday, week or month of the current month or year; negative counts from the end. `fit` says whether partial weeks count | 3rd day; last full week; 5th Friday |
| `weekday(d, n)` | The nth weekday d on or after the current day; negative n is on or before | Next Moonday |
| `at(month, day)` | The given month and day in the current year, or the last real day before it if it doesn't exist | A 30th-day birthday in a 28-day month |

Examples:

- **2 years later:** `shift(2, year)`
- **3rd day of the month after next:** `shift(2, month) → toStart(month) → nth(3, day)`
- **Last Moonday of the year:** `toEnd(year) → weekday(Moonday, -1)`

### Rules

- **Missing days.** Month and year shifts that land on a day that doesn't exist fall back to the last real day before it, matching the age rule, and so does `at`. An `nth` that asks for something that doesn't exist (the 5th Friday of a month with 4) clamps to the nearest one and reports a miss, which a recurrence can skip.
- **Order-preserving.** Every operation must keep a later starting day at or after an earlier one. Ranges are evaluated by applying a difference to their earliest and latest values, which is only correct under this rule. Any new operation must satisfy it. (A binding names one inner point of its anchor, which is a single value; see [Checks](../format/checks.md#inner-values).)
- **Reversed ranges.** A binding's minimum can land after its maximum for some anchors ("+1 month" vs "+30 days" from a 31-day month). This is checked per anchor and raises a warning.

Further operations are added as use cases appear, each proven order-preserving before it is added.

## Bindings

A binding constrains one time point (the dependent) to a range of time differences from another (the anchor). Bindings connect arbitrary pairs of points, including the start and end of the same event, so a one-day event's end can move with its start.

### Point references

A reference names an event, which of its points (start or end), and, for a bounded point, which inner point (start, middle or end):

```json
{ "event": "<UUID>", "point": "start", "part": "mid" }
```

Cursors cannot be referenced, and neither can the middle of a bounded point with an indeterminate endpoint. Unknown points cannot be anchors or dependents; to bind something whose date is unknown, use a bounded point.

### Range

Each binding has a minimum and maximum time difference. Either can be:

- **Zero:** the same day as the anchor.
- **Equal to the other:** a fixed offset.
- **Absent:** unbounded on that side ("at least 3 days after", "no later than a year after").

Bindings follow the same rules as bounded points.

### Modes

- **Warn:** a violation raises a warning.
- **Move:** the dependent moves with the anchor. Allowed only when both points are exact.
- **One moving binding per point.** A point may have any number of warn bindings.
- **Cascades.** Moving an anchor moves its whole chain as one undo step. Points moved by a cascade can break their own warn bindings.

### Cycles

Circular bindings are forbidden. Adding a binding runs a cycle check on the binding graph and is rejected if it would create a cycle. A maximum chain length (`settings.chainLimit`: a default, or one set by benchmark) also caps chains for performance; bindings that exceed it are rejected.

### Invalidation

If a point's state changes so a binding is no longer valid (an anchor becomes unknown, or a move binding's anchor stops being exact), the binding raises an undismissable warning. The dependent keeps its last position until the user resolves it.

## Recurring events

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
- Time difference issues apply here too, since selectors and durations use the same operations.

## Cursors

The project has a current-moment cursor and an optional inspection cursor, both instants. Both are saved in the project's view state (`view.json`) and have no effect on warnings, constraints or bindings.

|  | Current day | Inspection cursor |
| --- | --- | --- |
| Exists | Always | Only when created |
| Movable | Only while no inspection cursor exists | Yes |
| Reference for relative display | When no inspection cursor exists | Whenever it exists |
| Greys out the future region | Yes | No |
| Shared across viewports | Yes | Yes |

- **Current day** must always be an exact date.
- **Deleting the inspection cursor** returns relative views to the current day.
- **Snapping** (toggleable): the cursor snaps to exact time points of visible events, including the inner points of bounded points. With snapping off, it slides freely by day.
- **Date box:** the active cursor's date is shown in a box in a corner, where it can also be typed in.

## Warnings and the unknowns list

Warnings are entities with UUIDs, stored like everything else. They are either dismissable or undismissable, and all active warnings stay in the warnings list whether dismissed or not.

- **Dismissable:** removed from view on screen, but still listed as active.
- **Undismissable:** cannot be removed from view.
- **Re-evaluation.** When the conditions behind a warning change, it is re-evaluated and returns according to the new circumstances, even if it was dismissed.
- **Maybe** results raise warnings only when a binding is involved.

The unknowns list holds every event with an unknown start or end, including the default unknown births of new and stub people, and every relationship with no start bound. The warnings list and the unknowns list sit together, and both can be filtered and searched.

### Enforcement levels

Every check is a rule with an enforcement level kept separate from the check itself, so a rule can be tightened later without rewriting it.

| Level | Effect |
| --- | --- |
| Dismissable warning | Shown until dismissed; stays in the active list |
| Undismissable warning | Always shown; stays in the active list |
| Block | The change is refused, with an explanation |

Block is built into the infrastructure but not yet assigned to any rule. Undismissable warnings will likely become blocks after the first release, trading flexibility for guaranteed consistency.

### Built-in checks

| Check | Level |
| --- | --- |
| Event breaks the validity rules | Undismissable |
| Binding invalidated by a state change | Undismissable |
| Recurrence override that doesn't match its instance (only in files edited outside the app) | Undismissable |
| Recurrence overrides detached by a rule edit | Dismissable |
| Broken reference found on load | Undismissable |
| Participant outside their lifetime (before birth or after death) | Dismissable |
| Relationship ends before it starts | Undismissable |
| Relationship has the wrong roles or participant count for its kind | Undismissable |
| Relationship participant not alive at its start (including a parent who died before the child's birth) | Dismissable |
| Biological parent relationship that does not start at the child's birth | Dismissable |
| Parentage cycle (a person is their own ancestor) | Dismissable |
| Binding range violated (warn mode) | Dismissable |

| Person dies before they are born | Undismissable |
| Saved filters that refer to each other in a loop | Undismissable |
| Recurrence rule that can't be expanded | Undismissable |

A participant whose lifetime only *might* exclude the event (a maybe) raises no warning, since maybe results only warn through bindings.

The exact condition of each check, its rule id and the entities it names are defined in [Checks](../format/checks.md), which is normative. The last three rows were added while writing those conditions out.

## Storage

A project is a folder of JSON files, one per entity, each identified by a UUID. References between entities always use UUIDs, so renaming never breaks links. Individual elements cannot be exported, since everything is interconnected.

| Entity | Count per project | References |
| --- | --- | --- |
| Project | 1 | Timeline, wiki, settings and view |
| Timeline | 1 | Calendars; holds the span |
| Wiki | 1 | Home, header and sidebar articles |
| Settings | 1 | None; holds the default death state, chain limit, snap mode and strand lock |
| View | 1 | Saved filters, via its filter expressions; holds the cursors, global filter and strand layout |
| Calendar | 1 or more | — |
| Person | Many | Their birth and death events |
| Event (including births, deaths and the events that bound relationships) | Many | Participants (people, reserved entities or generic articles); places; its subject person, if a birth or death; its recurrence rule, if materialized |
| Relationship | Many | Participants and its start and end events (one way; derived in reverse on load); holds a kind and notes |
| Recurring rule (with overrides inside) | Many | Materialized overrides' events |
| Binding | Many | Anchor and dependent point references |
| Warning | Many | Entities involved; dismissal state |
| Place | Many | The places it is in (any number, no loops), each as an object to allow time spans later |
| Saved filter | Many | People, places, categories, tags and other saved filters in its expression |
| Article | Many | Optionally one subject entity (linked both ways); links to any other entities, parsed from its Markdown body. Generic entities are articles with no subject |
| Organization, state, language | Many | Reserved: a name and an optional article |

The full field-level layout, including folder structure and the per-file header, is in the [data model](../format/data-model.md). The normative format, which any client must follow, is in the [Project Format specification](../format/specification.md).

- **Schema versioning** is semantic, starting at 0.0.1 until the first release. Every file carries its own version, so migrations run per file.
- **Loading** checks that every reference points to an existing UUID. Broken references raise undismissable warnings instead of stopping the project from opening.

## Timeline display

The timeline viewport is a panel of one to four strands shown side by side. Each strand is a view of the same timeline with its own filter.

**Draft status.** Strands come from `view.json`, and cursors are drawn but can't be moved. Rule-based calendars and events (their names, dates and details) can be edited from the editor panel beside the timeline. Strand and filter editing, quick strands, relative dates, snapping and dragging are still to come. See the decision log on the [first read-only timeline](../decisions.md#first-read-only-timeline) and [first timeline editing](../decisions.md#first-timeline-editing) for the choices made where this section is silent.

### Layout

- **Time runs downward:** earlier at the top, later at the bottom. Each strand is a column.
- **Locked by default.** Strands scroll and zoom together; a toggle unlocks them.
- **Display calendar.** The toolbar picks the calendar the timeline shows, or the counter; the choice is saved in `view.json` as `display.timeline`. Moments are entered in the same calendar, with an optional local time, or as counter values. Ticks fall on that calendar's days, months and years, with local hours between days when zoomed in; the counter ticks at round SI steps.
- **Date columns.** Absolute dates run down the left edge and relative dates down the right, shared by all strands. A selected or hovered point shows its own exact values.
- **Cursors** are horizontal lines across every strand. The greyed-out future band spans all strands.

### Inside a strand

- **Exact points** are markers.
- **Bounded points** are shaded ranges, with a tick at the middle where one exists.
- **Indeterminate points** are arrows at the edge of the range.
- **Overlapping spans** split into sub-columns within the strand.
- **Dense periods** are clustered into a single marker showing the event count, which expands on click or zoom.

### Filters

- Each strand's filter is an expression over participants, places, types and tags, using & (AND), | (OR) and \~ (NOT).
- **Saved filters** are entities that can be named and reused.
- **A global filter** applies to every strand, with each strand's own filter on top.
- **Quick strands.** Clicking a person anywhere opens a strand filtered to them. With four strands open, the user chooses which to replace.
- **Strand header:** its filter, the number of events shown, and the number of matching unknown events, linking to the unknowns list.

### Between strands

- Selecting an event highlights it in every strand that shows it.
- An event created in a strand is pre-filled from its filter, such as a participant.
- The open strands, their filters and their order are saved in the project's view state (`view.json`).

## Wiki

The wiki holds articles. An article is an entity of its own and can optionally be linked to one person, place, event, organization, state or language; each of those has at most one article. An article with no such link stands for a generic entity: an object, species, philosophy or anything else. Related subjects keep separate articles and link to each other. The viewport is specified in the [Wiki design spec](./wiki.md).

| Article kind | Linked to | Structured data | Links into |
| --- | --- | --- | --- |
| Person | A person | Birth, death and relationships | Family tree; timeline |
| Place | A place | Parent places | Timeline (events located there) |
| Event | An event | Dates | Timeline |
| Organization, state, language | The reserved entity | Events and relationships it takes part in | Timeline |
| Generic entity | Nothing | None | — |

- **Content** beyond the structured data is organized by the user, written in Markdown.
- **Links** from an article can point to any other entity.
- **Participation.** Generic entities can be event participants, alongside people.

### Place hierarchy

- **Multiple parents.** A place can be inside any number of other places.
- **No loops.** Adding a containment link runs a cycle check, as for bindings, and is rejected if it would create a loop.
- **Filtering** for a place includes every place within it, at any depth.
- **Fixed for now, time-aware later.** Each parent entry in a place's file is an object rather than a bare UUID, so a time span can be added to it later. A time-aware hierarchy would then be evaluated at the cursor, like relationships in the family tree.

A map viewport linking places to physical spaces is a far-future goal.

## Open questions

### Deferred to their own discussions

- Timeline display (in progress)
- Editing
- Family tree viewport
- Map viewport (far future)
