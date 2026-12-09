# Lorebat documentation

## Documents

| Document | Kind | Status |
| --- | --- | --- |
| [Project Format — Specification](./format/specification.md) | Normative | Draft: layout, encoding, article bodies and entity links, versioning (0.0.7), validity, warning rule ids |
| [Project Format — Checks](./format/checks.md) | Normative | Draft: the exact condition and subjects of every warning rule |
| [Calendars — Specification](./format/calendars.md) | Normative | Draft: calendar arithmetic, time differences, recurrence periods, ages, calendar edits, golden vectors |
| [Data model](./format/data-model.md), [`schemas/`](../schemas/) | Explanatory; schemas normative | Draft: entities, objects, folder layout and header |
| [Timeline System — Design Spec](./design/timeline-system.md) | Design | Draft: calendar, time points, events, relationships, bindings, recurrences, warnings, display |
| [Engine Boundary — Design Spec](./design/engine-boundary.md) | Design | Draft: layers, storage, protocol, commands, queries, WASM conventions |
| [Wiki — Design Spec](./design/wiki.md) | Design | First draft: pages, structured panels, links, editing, deletion, search |
| [Astronomy — Design Spec](./design/astronomy.md) | Design | Built: bodies and systems, derived periods and distances, the Astronomy tab, the day length and the years and months calendars follow |
| [Decision log](./decisions.md) | Record | Resolved open questions and proposals |

- **`format/`** holds what any client must follow. Where a design document and a format document disagree, the format document wins.
- **`design/`** holds how Lorebat itself works and why.

## Reading order

1. [Timeline System](./design/timeline-system.md): what the project models.
2. [Data model](./format/data-model.md): how that model is stored.
3. [Specification](./format/specification.md), [Checks](./format/checks.md) and [Calendars](./format/calendars.md): the exact rules.
4. [Engine Boundary](./design/engine-boundary.md): how the app is built around it.
5. [Wiki](./design/wiki.md): the wiki viewport.
6. [Astronomy](./design/astronomy.md): the astronomical viewport.

## Still open

- **Sky-placed leap months** ([Calendars](./format/calendars.md#open-questions)): leap months placed by solar terms, as in the Chinese calendar.

## Discussions still to have

In rough order:

1. Editing.
2. The family tree viewport.
3. Conlangs.
