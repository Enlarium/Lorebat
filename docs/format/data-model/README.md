# Data model

How a project's data is structured. The JSON Schemas in [`schemas/`](../../../schemas/) implement it, and the [project format](../README.md) is the normative definition.

- **Entities** are persistent and identified. Each is one JSON file with a UUID. Entities can be referenced by other entities but never contained by them.
- **Objects** are embedded values inside entities. They have no UUID and cannot be referenced on their own.

Every entity type has a schema and loads, but the app can't yet create all of them ([requirements](../../requirements/README.md)).

| Document | Covers |
| --- | --- |
| [Common](./common.md) | Header, named entities, references |
| [Project roots](./project.md) | Project, timeline, wiki, settings, view |
| [Time](./time.md) | Time points, time differences, calendar, event, recurrence, binding |
| [World](./world.md) | Person, relationship, place, article, reserved types, filter, warning |
| [Bodies](./bodies.md) | Astronomical bodies |

Folders and file names are in [Project layout](../project-layout.md); quantities in [Quantities](../quantities.md).
