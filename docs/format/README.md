# Project format

The on-disk format of a Lorebat project, precise enough that any client can read, display and edit the same project. This folder, together with [`schemas/`](../../schemas/) and the two requirement documents named below, is normative.

| Document | Subject |
| --- | --- |
| [Project layout](./project-layout.md) | Identity, isolation, folders and files |
| [Encoding](./encoding.md) | UTF-8 and canonical form |
| [Article bodies](./article-bodies.md) | Markdown dialect, entity links, live values |
| [Quantities](./quantities.md) | Exact decimals and unit factors |
| [Time points](./time-points.md) | What a stored moment means |
| [Versioning](./versioning.md) | Format versions and schema identifiers |
| [Validity](./validity.md) | What stops a project opening |
| [Data model](./data-model/README.md) | Every entity and embedded object |
| [Calendars](./calendars/README.md) | Calendar arithmetic |

Parts of the format that Lorebat doesn't implement yet are kept with the requirements, and are just as normative for the data they describe: [checks](../requirements/checks.md) (when each warning exists), [time differences](../requirements/time-differences.md) and [recurrence expansion](../requirements/recurrences.md).

Where an explanatory or application document disagrees with a normative one, the normative one wins.

The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are to be read as in RFC 2119.

## Conformance

- **Structure** is defined by the JSON Schemas (draft 2020-12) in [`schemas/`](../../schemas). Every entity file MUST validate against `schemas/entity.schema.json`.
- **Everything else** (layout, encoding, canonical form, versioning and the rules that JSON Schema can't express) is defined here.
- A **reader** is a client that opens a project. A **writer** is a client that changes one. A writer is also a reader, and MUST meet both sets of rules.
- The format is **strictly closed.** It has no extension mechanism. A client MUST NOT write any file, field or value this specification doesn't define. A client that needs to store data of its own MUST store it outside the project folder.
