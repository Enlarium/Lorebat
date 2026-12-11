# Header, names and references

## Header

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

## Named entities

Person, place, event, organization, state, language and body also have:

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string | Display name. The source of truth, also for the title of the entity's article, which has no title of its own. |
| `aliases` | string[] | Alternative names, used in search. |
| `article` | uuid? | The backing article, if any. |

## References

- References are bare UUID strings.
- Two-way links are stored on both sides and checked on load. A mismatch raises an undismissable warning (broken reference).
  - article `subject` ↔ entity `article`
  - person `birth`/`death` ↔ event `subject`
- A relationship's `start` and `end` bounds point one way only. One event can bound many relationships (a wedding ends a betrothal and starts a marriage), so the engine derives the event → relationships index on load instead of storing it.
