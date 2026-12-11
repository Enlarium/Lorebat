# Checks

When each warning exists. Normative, part of the [project format](../format/README.md): two clients that run checks on the same project MUST arrive at the same set of warnings. Lorebat doesn't run checks yet: it keeps the warning files it finds. How warnings are shown is in [Warnings](./warnings.md).

The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are to be read as in RFC 2119.

## Warning lifecycle

- **Exact match.** A writer that runs checks MUST, whenever it saves, leave exactly one warning file for each condition below that holds in the saved data, and no others. A warning is identified by `rule` plus `subjects`; each rule below says what its subjects are.
- **Creation and removal.** When a condition starts to hold, a warning is created with `dismissed: false`. When it stops holding, the warning file is deleted.
- **Dismissal.** `dismissed` is kept for as long as the condition holds, across saves and sessions. A warning that is deleted and later raised again starts undismissed. `dismissed` MUST be `false` for an undismissable rule; a reader that finds `true` there treats it as `false`, and a writer rewrites it.
- **Stale warnings.** A writer that runs checks deletes any warning whose rule id it doesn't know, or whose condition no longer holds, including one whose subjects no longer exist. A warning's `subjects` are not references: they are never checked by `reference.broken`.
- **Subjects** are written in ascending order without duplicates, as the format requires. "Subjects: [A, B]" below names the set, not an order.
- **One warning per identity.** If a condition holds for the same subjects for several reasons (two broken references in one event, say), there is still one warning.

A reader that runs no checks keeps the warning files it finds and MUST NOT change them.

## Definitions

### Values and sentinels

A **value** is either an instant (an integer) or one of two sentinels: **past**, which sorts before every instant, and **future**, which sorts after every instant. Arithmetic on a sentinel returns the same sentinel. Two equal sentinels are not ordered against each other (see below).

### Low and high

Every time point that is not unknown has a **low** and a **high** value, the earliest and latest it can mean:

| State | low | high |
| --- | --- | --- |
| Exact `t` | `t` | `t` |
| Indeterminate past | past | past |
| Indeterminate future | future | future |
| Bounded | its `start` endpoint's value | its `end` endpoint's value |

An unknown point has neither.

### Inner values

A [PointRef](../format/data-model/time.md#pointref) names one **inner value** of a point:

- On an exact point, every `part` is its instant.
- On an indeterminate point, every `part` is its sentinel.
- On a bounded point, `start` is low, `end` is high, and `mid` is ⌊(low + high) / 2⌋. `mid` is **undefined** if either endpoint is indeterminate.
- On an unknown point, every `part` is undefined.

An inner value is a single value, so a binding compares single values, not spans. Uncertainty enters a binding only through sentinels.

### Three-valued comparison

Comparisons give **yes**, **no** or **maybe**.

- Two values `a` and `b`: `a < b` is yes if `a` sorts strictly before `b`, and no if `b` sorts before or equal to `a`. If both are the same sentinel, every comparison between them is maybe.
- Two points `P` and `Q` (compared as whole spans, as [Bounds](../format/data-model/world.md#bound) are): "`P` is before `Q`" is yes if high(P) < low(Q), no if low(P) ≥ high(Q), and maybe otherwise. If either point is unknown, the result is maybe.
- **Firing.** A rule fires on **yes** only, except the binding rules (`binding.rangeViolated`), which also fire on **maybe**, as the timeline spec requires.

### Time differences

A [TimeDifference](../format/data-model/time.md#timedifference) is applied to a value in the `calendar` of the binding or recurrence that owns it, as [Calendars](./time-differences.md) defines. Applied to a sentinel, it returns the sentinel. If a result leaves the timeline's `span`, it becomes the sentinel on that side. A difference is **unusable** as Calendars defines: it uses days other than plain day shifts, weeks, months or years while its owner's `calendar` is null or names no calendar, a `weekday` index is not below the calendar's number of weekdays, or an `at` month id names no month of the calendar.

The **span** below is the timeline's `span`, `min` to `max`, in seconds. Values compared below are instants. No calendar is primary.

### People and lifetimes

- A **person participant** is a participant whose `entity` is a person.
- A person's **birth** and **death** are the events their `birth` and `death` fields name, if those resolve. A missing side imposes no condition.
- A person is **definitely not alive at** point `S` if `S` is before the birth's `start` (yes), or the death's `end` is before `S` (yes).

### Lent participants

A relationship's person participants are **lent** to the events its `start` and `end` bounds name. For lifetime checks they count as participants of those events, as the timeline spec requires, but they are never stored there.

### Relationship points

- The **start point** of a relationship is the time point its `start` bound names: `point` of the event `start.event`. If `start` is null or doesn't resolve, the relationship has no start point.
- The **end point** is the same for `end`.

## Rules

Each rule gives its condition, its subjects and its level. The level is repeated from the [registry](#rule-registry), which is authoritative.

### file.misplaced

**Undismissable.** A file in a typed folder whose name is not `<uuid>.json` for its header `uuid`, or whose header `type` doesn't match the folder.

Subjects: [the file's header `uuid`].

A misplaced file is still loaded as the entity its header says. Two files claiming the same uuid are fatal, not misplaced.

### reference.broken

**Undismissable.** A reference that doesn't resolve to an entity of the expected type, or a two-way link whose sides disagree.

One-way references, with the type each must resolve to:

| Field | Must be |
| --- | --- |
| wiki `home`, `header`, `sidebar` | article |
| named entity `article` | article |
| article `subject` | person, place, event, organization, state, language or body |
| event and relationship `participants[].entity` | person, organization, state, language, or an article with no `subject` |
| event `places[]`, place `parents[].place`, recurrence `template.places[]` and override `patch.places[]` | place |
| event `subject` | person |
| person `birth` | event with `kind: "birth"` |
| person `death` | event with `kind: "death"` |
| event `recurrence.rule` | recurrence |
| recurrence override `event` (materialized) | event |
| relationship `start.event`, `end.event` | event |
| binding `anchor.event`, `dependent.event` | event |
| binding and recurrence `calendar`, when not null | calendar |
| calendar `yearNumbering.boundaries[].event` | event |
| filter expressions, in saved filters and `view.json`: `participant` | as for participants above |
| filter expressions: `place` | place |
| filter expressions: `filter` | filter |
| body `parent`, when not null | body |

Two-way links, which must agree on both sides:

- Article `subject` = X ⇔ X's `article` = that article.
- Person `birth` = E ⇔ E has `kind: "birth"` and `subject` = that person; likewise for `death`. A `birth` or `death` event whose `subject` person doesn't name it back is a mismatch.
- Recurrence override `k` with `status: "materialized"` and `event` = E ⇔ E's `recurrence` is `{ rule: that recurrence, index: k }`.
- A `materialized` entry in a recurrence's `detached` list with `event` = E ⇔ E's `recurrence` is `{ rule: that recurrence }`, with no `index`.

Subjects: for a one-way reference, [the referring entity]. For a two-way mismatch, both entities, where both exist; otherwise the one that exists. For a filter expression in `view.json`, the view.

A `display` calendar in `view.json` that names no calendar is not a reference either: the view shows the counter.

Links inside article bodies ([entity links](../format/article-bodies.md#entity-links)) are not references in the format's sense. A body link to a missing entity is shown as such by the wiki, and raises no warning.

Timeline `calendars`, the body and month ids inside calendars (`body`, `satellite`, `leapMonth`, leap-rule `month`), and the project's root references, are not covered here: a failure in them is fatal (see [Validity](../format/validity.md)). An `at` operation's `month` is checked as usability, by `binding.invalidated` and `recurrence.invalid`.

### place.cycle

**Undismissable.** The graph of place → parent place, over references that resolve, has a strongly connected component of more than one place, or a place that is its own parent.

Subjects: [every place in the component]. One warning per component.

### body.cycle

**Undismissable.** The graph of body → parent body, over references that resolve, has a strongly connected component of more than one body, or a body that is its own parent. Such bodies belong to no system, so nothing physical is computed for them.

Physical checks on bodies (a body outside its parent's Hill sphere, crossing orbits, an implausible temperature …) are not rules of this registry: they are computed for display, never stored or dismissed, in three tiers (error, warning, hint), as the [Astronomy module spec](../astronomy/physics/validation.md) defines them. An error never blocks a save.

Subjects: [every body in the component]. One warning per component.

### filter.cycle

**Undismissable.** The graph of saved filter → saved filter, through `filter` leaves of their expressions, has a strongly connected component of more than one filter, or a filter that refers to itself.

Subjects: [every filter in the component]. One warning per component.

A filter in a cycle matches nothing when evaluated.

### binding.cycle

**Undismissable.** In the **binding graph**, each node is an event's time point (an event plus `start` or `end`), and each binding is an edge from its anchor's point to its dependent's point. `part` doesn't affect the graph. The condition is a strongly connected component of more than one node, or a binding whose anchor and dependent are the same point.

Subjects: [every binding whose anchor and dependent are both in the component]. One warning per component.

### binding.chainLimit

**Undismissable.** Ignoring every binding in a cycle, the **depth** of a node is the number of bindings on the longest path that ends at it. Nodes with no incoming binding have depth 0. A binding fires if its anchor's depth + 1 is more than `settings.chainLimit`.

Subjects: [the binding]. One warning per binding.

### binding.invalidated

**Undismissable.** A binding fires if any of these hold:

- Its anchor's or dependent's inner value is undefined: the point is unknown, or it names `mid` of a bounded point with an indeterminate endpoint.
- Its `mode` is `move` and either point is not exact.
- Its `mode` is `move` and another `move` binding has the same dependent point (event and `point`). Every such binding fires.
- Its `min` or `max` is unusable.

Subjects: [the binding].

### binding.rangeViolated

**Dismissable.** For a binding that doesn't fire `binding.invalidated` or `binding.cycle`: let `a` be the anchor's inner value and `d` the dependent's. The allowed range runs from `a` + `min` (past if `min` is null) to `a` + `max` (future if `max` is null). The rule fires if "`d` is inside the range" is no or maybe.

Subjects: [the binding].

- This covers **reversed ranges**: if `a` + `min` is after `a` + `max`, no `d` is inside, and the rule fires for that anchor.
- It applies in both modes. The engine keeps move bindings satisfied, so in `move` mode it fires only on data that arrived from outside.

### event.invalid

**Undismissable.** An event whose `start` or `end` breaks the validity rules:

- `start` is indeterminate future, or `end` is indeterminate past.
- `start` and `end` are both known, and low(start) > low(end) or high(start) > high(end), comparing values as defined above. Equal sentinels compare equal here.
- An exact instant or exact endpoint in `start` or `end` lies outside the span.

Subjects: [the event].

### calendar.eraUnresolved

**Dismissable.** A calendar with `eras` year numbering, and a boundary whose `event` resolves to an event whose `start` is not exact. The boundary is ignored for display and input, as [Calendars](../format/calendars/dates.md#year-numbering) defines. A boundary whose `event` doesn't resolve is ignored too, and fires `reference.broken` instead.

Subjects: [the calendar, the event].

### person.deathBeforeBirth

**Undismissable.** A person whose death event's `end` is before their birth event's `start` (yes).

Subjects: [the person].

### participant.outsideLifetime

**Dismissable.** For an event E and a person P who is a participant of E, directly or lent: P is definitely not alive for the whole of E. That holds if E's `end` is before P's birth's `start` (yes), or P's death's `end` is before E's `start` (yes).

It is not evaluated for:

- P's own birth and death events.
- A participant lent by a relationship to the event named by that relationship's `start` bound. `relationship.participantNotAlive` covers that pair.

Subjects: [E, P].

### relationship.endsBeforeStart

**Undismissable.** A relationship with both a start point and an end point, whose end point is before its start point (yes). A death that ends the relationship is not an end point for this rule.

Subjects: [the relationship].

### relationship.invalidRoles

**Undismissable.** A relationship whose participants don't fit its kind:

| Kind | Fires unless |
| --- | --- |
| `dating`, `betrothed` | At least 2 participants, every `role` is `partner` |
| `married` | At least 2 participants, every `role` is `spouse` |
| `parent` | Exactly 2 participants, one `role: "parent"` and one `role: "child"`, and the child is a person |
| `general` | At least 2 participants |

In every kind, two participants with the same `entity` also fire this rule.

Subjects: [the relationship].

### relationship.participantNotAlive

**Dismissable.** A relationship with a start point S, and a person participant P who is definitely not alive at S. This includes a parent who died before the child's birth.

Subjects: [the relationship, P].

### relationship.biologicalParentNotAtBirth

**Dismissable.** A relationship with `kind: "parent"` and `nature: "biological"` that doesn't fire `relationship.invalidRoles`, whose `start` is null, or whose `start.event` is not the child's `birth` event. `start.point` doesn't matter.

Subjects: [the relationship].

### relationship.parentageCycle

**Dismissable.** In the graph of person → person, with one edge from parent to child for each `parent` relationship that doesn't fire `relationship.invalidRoles`, a strongly connected component of more than one person, or a person who is their own parent.

Subjects: [every `parent` relationship whose two participants are both in the component]. One warning per component.

### recurrence.invalid

**Undismissable.** A recurrence that can't be expanded:

- Its `start` lies outside the span.
- Its `period` uses weeks, months or years while its `calendar` is null or names no calendar, or its `selector` or `duration` is unusable.
- Its `start` is not the start of period 0, or instance 0 doesn't exist (see [Recurrence periods](./recurrences.md#expansion)).
- Its `end` is a time point that fails the validity rules for an event start.

Subjects: [the recurrence].

### recurrence.overrideOrphaned

**Undismissable.** For a recurrence that doesn't fire `recurrence.invalid`, and an override at index `k`, under the current rule, either:

- instance `k` doesn't exist: `k` ≥ `count` for a count end; the instance's start is after the end point (yes) for a time-point end; or the selector has no match in its period and `missing` is `skip`; or
- instance `k`'s start is not the override's `expected` instant.

Subjects: [the recurrence]. One warning per recurrence, however many overrides are orphaned. Entries in `detached` are not checked here.

### recurrence.overrideDetached

**Dismissable.** A recurrence whose `detached` list is not empty: renumbering found no instance for those overrides, and they wait to be reattached or deleted.

Subjects: [the recurrence]. One warning per recurrence, however many overrides are detached.

## Not checks

These are handled when the project is read or written, and never raise a warning:

- **Cursors** outside the span are clamped to it on load, and `view.json` is marked to be rewritten.
- **Canonical form.** A file that is valid but not canonical is rewritten in canonical form the next time it is saved.
- **Migration.** A file at an older version is migrated and rewritten.

## Rule registry

Warning files store their check's id in `rule`. The ids are part of the format: a writer MUST use these ids for these checks and MUST NOT write any other id. A warning's identity is `rule` plus `subjects`.

| Rule id | Check | Level |
| --- | --- | --- |
| [`file.misplaced`](#filemisplaced) | A file's name or folder doesn't match its header | Undismissable |
| [`reference.broken`](#referencebroken) | Broken reference or two-way link | Undismissable |
| [`place.cycle`](#placecycle) | A loop in the place hierarchy | Undismissable |
| [`body.cycle`](#bodycycle) | A loop among bodies' parents | Undismissable |
| [`filter.cycle`](#filtercycle) | A loop among saved filters | Undismissable |
| [`binding.cycle`](#bindingcycle) | A cycle in the binding graph | Undismissable |
| [`binding.chainLimit`](#bindingchainlimit) | A binding chain longer than the chain limit | Undismissable |
| [`binding.invalidated`](#bindinginvalidated) | Binding invalidated by a state change | Undismissable |
| [`event.invalid`](#eventinvalid) | Event breaks the validity rules | Undismissable |
| [`calendar.eraUnresolved`](#calendareraunresolved) | A named-era boundary has no exact start day | Dismissable |
| [`person.deathBeforeBirth`](#persondeathbeforebirth) | Person dies before they are born | Undismissable |
| [`recurrence.invalid`](#recurrenceinvalid) | Recurrence rule can't be expanded | Undismissable |
| [`recurrence.overrideOrphaned`](#recurrenceoverrideorphaned) | Recurrence override that doesn't match its instance | Undismissable |
| [`recurrence.overrideDetached`](#recurrenceoverridedetached) | Recurrence overrides detached by a rule edit, waiting to be reattached or deleted | Dismissable |
| [`relationship.endsBeforeStart`](#relationshipendsbeforestart) | Relationship ends before it starts | Undismissable |
| [`relationship.invalidRoles`](#relationshipinvalidroles) | Relationship has the wrong roles or participant count for its kind | Undismissable |
| [`participant.outsideLifetime`](#participantoutsidelifetime) | Participant outside their lifetime (before birth or after death) | Dismissable |
| [`relationship.participantNotAlive`](#relationshipparticipantnotalive) | Relationship participant not alive at its start | Dismissable |
| [`relationship.biologicalParentNotAtBirth`](#relationshipbiologicalparentnotatbirth) | Biological parent relationship that does not start at the child's birth | Dismissable |
| [`relationship.parentageCycle`](#relationshipparentagecycle) | Parentage cycle (a person is their own ancestor) | Dismissable |
| [`binding.rangeViolated`](#bindingrangeviolated) | Binding range violated | Dismissable |

- The level belongs to the rule, not to the warning file. Projects can't change it yet.
- `dismissed` MUST be `false` on a warning whose rule is undismissable.
- Each check's exact condition and subjects are defined in [Checks](./checks.md), which is normative.
