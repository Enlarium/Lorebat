# World entities and objects

## Person

Named entity.

| Field | Type |
| --- | --- |
| `birth` | uuid (event) |
| `death` | uuid (event) |
| `notes` | string |

- Weddings, divorces, adoptions and similar events are `general` events, usually with a `category`. What makes them relationship transitions is the relationships that point at them.

## Relationship

A state that holds between participants over a span, such as dating, betrothed, married or parent of. Events bound it; they are not part of it.

| Field | Type | Notes |
| --- | --- | --- |
| `kind` | `dating` \| `betrothed` \| `married` \| `parent` \| `general` | |
| `customKind` | string | Only for `general`, where it is required. |
| `participants` | Participant[] (at least 2) | Roles are fixed per kind; see [relationship kinds](../../requirements/relationships.md#kinds). |
| `start` | Bound \| null | null means the start is unknown. |
| `end` | Bound \| null | null means no explicit end: ongoing, or ended by a death if the kind ends on death. |
| `endsOnDeath` | bool | Only for `general`, where it is required. Built-in kinds take it from the kind table. |
| `nature` | `biological` \| `adoptive` \| `other` | Only for `parent`, where it is required. |
| `notes` | string | |

- All time information lives in the bounding events.
- Parentage is pairwise: a child with two parents has two `parent` relationships.

## Participant

```json
{ "entity": "<uuid>", "role": "parent" }
```

`role` is optional free text. The entity may be a person, organization, state, language or generic article.

## Bound

```json
{ "event": "<uuid>", "point": "end" }
```

One edge of a relationship's span: the `start` or `end` time point of an event. It has no `part`, because a bounded point is compared as a whole, with maybe results.

Why a Bound rather than a TimePoint or a bare event UUID:

- **Not a TimePoint.** Storing a date on the relationship would duplicate the event's date, and the two would drift when the event moves. One event can also bound several relationships, such as a wedding that ends a betrothal and starts a marriage, so pointing at the event keeps one source of truth. The event also records *what* happened (a divorce, not just a date) and already supports bindings, filters, uncertainty and the unknowns list.
- **Not a bare UUID.** Events are spans, so a reference to one doesn't say which day the edge falls on. A fixed rule (start bounds use the event's end, end bounds use its start) fits a multi-day wedding but not a months-long divorce, where the marriage lasts until the divorce is final. `point` covers both without forcing the user to split events.
- **Room to grow.** Like ParentLink, it is an object so that fields (such as `part`) can be added later without a migration.

The editor fills in `point` by default (the event's end for a start bound, its start for an end bound), so the user rarely has to set it.

## Place

Named entity.

| Field | Type |
| --- | --- |
| `parents` | ParentLink[] |

The parent graph has no loops. A future map adds an optional position object here, and no Map or Location entity exists yet.

## ParentLink

```json
{ "place": "<uuid>" }
```

It is an object rather than a bare UUID so that a time span can be added later.

## Article

An article either has a subject or stands for a generic entity, such as an object, a species or a philosophy.

| Field | Type | Notes |
| --- | --- | --- |
| `title` | string? | Generic articles only, where it is required. An article with a subject shows its subject's `name`. |
| `aliases` | string[]? | Generic articles only. Alternative titles, used in search. |
| `subject` | uuid? | One person, place, event, organization, state, language or body. |

- The body is a sibling file, `articles/<uuid>.md`, so diffs stay clean. It is [GitHub Flavored Markdown without raw HTML](../article-bodies.md#markdown-dialect).
- Links to other entities are written as `[[<uuid>]]` or `[[<uuid>|<label>]]` ([entity links](../article-bodies.md#entity-links)). They are parsed from the body and not stored.
- A generic article can be an event or relationship participant, as people and the reserved types can.

## Organization, State, Language (reserved)

Named entities with no other fields yet. They exist so that articles, participants and links can point at them now.

## Filter (saved)

| Field | Type |
| --- | --- |
| `name` | string |
| `expr` | FilterExpr |

## FilterExpr

A tree with one key per node:

```json
{ "and": [ { "participant": "<uuid>" }, { "not": { "tag": "minor" } } ] }
```

- **Operators:** `and` and `or` take arrays; `not` takes a single expression.
- **Leaves:** `participant`, `place` (includes descendants), `category`, `tag`, or `filter` (a saved filter's uuid).

## Warning

| Field | Type | Notes |
| --- | --- | --- |
| `rule` | string | The id of the check that raised it. |
| `subjects` | uuid[] | Sorted. |
| `dismissed` | bool | |

A warning's identity is `rule` plus `subjects`, so re-evaluation finds and updates the same warning. The enforcement level comes from the rule, not the warning. [Checks](../../requirements/checks.md) defines each rule's condition and subjects.
