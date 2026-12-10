# Project Format — Specification

Dec 7, 2026 · @Xav

## Overview

This document defines the on-disk format of a Lorebat project, precisely enough that any client, not only Lorebat, can read, display and edit the same project. It is normative, together with [Checks](./checks.md), which defines when each warning exists, and [Calendars](./calendars.md), which defines calendar arithmetic. The [data model](./data-model.md) explains the entities and why they are shaped as they are, and the [Timeline System design spec](../design/timeline-system.md) gives their behaviour; neither overrides this document.

The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are to be read as in RFC 2119.

## Conformance

- **Structure** is defined by the JSON Schemas (draft 2020-12) in [`schemas/`](../../schemas/). Every entity file MUST validate against `schemas/entity.schema.json`.
- **Everything else** (layout, encoding, canonical form, versioning and the rules that JSON Schema can't express) is defined here.
- A **reader** is a client that opens a project. A **writer** is a client that changes one. A writer is also a reader, and MUST meet both sets of rules.
- The format is **strictly closed.** It has no extension mechanism. A client MUST NOT write any file, field or value this specification doesn't define. A client that needs to store data of its own MUST store it outside the project folder.

## Projects

### Identity

- A project is exactly one folder, its **project folder**. A folder is a project if and only if it contains `project.json` at its root, and that file is a JSON object with `"type": "project"` and `"format": "lorebat"`.
- **Format marker.** `project.json` carries `"format": "lorebat"` right after its header. The name `project.json` is common to other tools, so the marker is what identifies a Lorebat project. A reader MUST check the marker before reading any other file. A folder without it is **not a Lorebat project**, which is distinct from an invalid one: the reader MUST NOT report schema or validity errors for it, and MUST NOT write to it.
- Projects have no global registry and no global identity. A project's `project.json` uuid identifies it only for display and diagnostics; clients MUST NOT rely on it being unique across projects.

### Isolation

- Every reference in a project MUST resolve to an entity in the same project folder. References MUST NOT cross projects.
- UUIDs MUST be unique within a project. They are not required to be unique across projects: a copied project folder is a separate, valid project that shares every UUID with its source.
- A client MUST NOT store any part of a project's data outside its project folder. It MUST NOT store client or application data (recent projects, window layout, client preferences that aren't about this project) inside it.
- A client that holds several projects open at once MUST keep them fully independent: no change, undo step, cache or warning in one may affect another. The [Engine Boundary design spec](../design/engine-boundary.md#multiple-projects) describes how Lorebat does this.

## Layout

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

### Root entities

| File | Header `type` | Referenced from |
| --- | --- | --- |
| `project.json` | `project` | — |
| `timeline.json` | `timeline` | `project.timeline` |
| `wiki.json` | `wiki` | `project.wiki` |
| `settings.json` | `settings` | `project.settings` |
| `view.json` | `view` | `project.view` |

- Every project MUST have exactly these five root entities, each once, at these names.
- The uuid in each root file MUST equal the matching reference in `project.json`.
- "Root entity" means one per project. Nothing in the format is global to a client.

### Typed folders

| Folder | Header `type` |
| --- | --- |
| `calendars/` | `calendar` |
| `events/` | `event` |
| `people/` | `person` |
| `relationships/` | `relationship` |
| `places/` | `place` |
| `articles/` | `article` |
| `recurrences/` | `recurrence` |
| `bindings/` | `binding` |
| `warnings/` | `warning` |
| `filters/` | `filter` |
| `organizations/` | `organization` |
| `states/` | `state` |
| `languages/` | `language` |
| `bodies/` | `body` |

- Each file in a typed folder MUST be named `<uuid>.json`, where `<uuid>` is the file's header `uuid`, and its header `type` MUST match the folder.
- `articles/` MAY also hold `<uuid>.md`, the body of the article `<uuid>.json`. An article with no `.md` file has an empty body. A `.md` file without its `.json` is invalid.
- A typed folder MAY be absent when it would be empty. Writers SHOULD NOT create empty typed folders.

### Other files

- Readers MUST ignore every entry whose name starts with `.` (such as `.git/` and `.gitignore`), at any depth.
- Readers MUST ignore files and folders at the root that are not listed above (a `README.md`, say). Writers MUST NOT create, change or delete them.
- Any other file inside a typed folder is invalid.

## Encoding

### Entity files

- UTF-8, with no byte-order mark.
- LF line endings, and one LF at the end of the file.
- A single JSON object, as defined by RFC 8259. Duplicate keys are invalid.

### Canonical form

Writers MUST write every entity file in canonical form, so that the same data always produces the same bytes and diffs stay small. Readers MUST accept any valid JSON, canonical or not; a non-canonical file is rewritten in canonical form the next time it is saved.

- **Indentation:** one tab per level. Each key–value pair and each array element is on its own line. An empty array is `[]` and an empty object is `{}`.
- **Separators:** `": "` between a key and its value, with no space before a comma.
- **Key order:** the header first (`uuid`, `type`, `version`), then every other field in the order of its schema's `properties`. Nested objects follow the order of their own schema. The keys of a free map (such as recurrence `overrides`) are in ascending order: numeric keys numerically, others by code point.
- **Strings:** only `"`, `\` and control characters are escaped. Other characters, including non-ASCII ones, are written as-is.
- **Numbers:** integers only, in plain decimal, with no exponent, fraction or leading `+`.
- **UUIDs:** lowercase. The schema accepts only lowercase UUIDs, so an uppercase one makes the file fail its schema.
- **Optional fields:** an optional field with no value is omitted, not written as `null`. `null` is written only where the schema allows it and it carries meaning (such as `cursors.inspection`). An optional array with no elements is omitted.
- **Order inside arrays:** order is meaningful and is kept as the user left it, except where a schema or this document fixes it. Warning `subjects` are in ascending order.

`JSON.stringify(value, null, "\t")` followed by `"\n"`, applied to an object built in canonical key order, produces canonical form.

### Article bodies

`articles/<uuid>.md` is UTF-8 with no byte-order mark, LF line endings and one LF at the end of the file. A body that breaks these rules is fatal, as an entity file would be. An empty body is written as no file: a writer deletes the `.md` file when the body becomes empty, and never writes an empty one.

#### Markdown dialect

Bodies are [GitHub Flavored Markdown](https://github.github.com/gfm/): CommonMark with tables, strikethrough, task lists and extended autolinks.

- **No raw HTML.** HTML blocks and inline HTML are shown as literal text. They are never interpreted.
- **Images** MAY point to absolute `http:` or `https:` URLs. A client MAY decline to load them. The project folder holds no image files.

#### Entity links

An entity link points to an entity by uuid, so renaming the entity never breaks it:

```
[[<uuid>]]
[[<uuid>|<label>]]
```

- `<uuid>` is a lowercase UUID in canonical form, as in [`uuid.schema.json`](../../schemas/common/uuid.schema.json).
- `<label>` is everything from the first `|` up to the next `]]`. It MUST NOT be empty or contain a line ending. A further `|` is part of the label. The label is plain text: Markdown inside it is not interpreted.
- With no label, a client shows the entity's current display name: its `name`, or for an article its subject's `name` or its own `title`. With a label, it shows the label.
- An entity link is recognised as an inline element before other inline parsing, except inside code spans, code blocks and autolinks, where `[[` is literal text. `\[[` is a literal `[[`.
- A `[[…]]` whose content does not match either form above is literal text.
- An entity link MAY point to an entity of any type. A link whose uuid names no entity is still a link. It is shown as missing, and it raises no warning (see [Checks](./checks.md#referencebroken)).

Entity links are not stored anywhere else. A client that needs them, for backlinks say, parses the bodies.

## Quantities

Bodies ([data model](./data-model.md#body)) store physical values that span many orders of magnitude, while canonical form allows only integers. They are exact decimals:

- A **Decimal** is `{ "m": <int>, "e": <int> }`, the number m × 10^e. A **Quantity** adds a `unit`: `{ "m": 1989, "e": 27, "unit": "kg" }`.
- The digits are kept as the user typed them: `1.50 au` is `{ m: 150, e: −2, unit: "au" }`, and reads back as `1.50`. Writers MUST NOT normalize them.
- A quantity's mantissa is a positive safe integer (1 to 2⁵³ − 1) and its exponent is from −60 to 60. The one exception is a temperature in `celsius`, whose mantissa may be zero or negative; readers ignore a temperature at or below absolute zero. A decimal's mantissa may be zero or negative, and its exponent is from −30 to 30.
- The unit fixes the dimension, and the schema allows only the units of the field's dimension. Readers convert to SI with these factors, which are definitions of the format:

| Dimension | Unit | SI factor |
| --- | --- | --- |
| Mass | `kg` | 1 kg |
| | `earthMass` | 5.972 17 × 10²⁴ kg |
| | `jupiterMass` | 1.898 12 × 10²⁷ kg |
| | `solarMass` | 1.988 41 × 10³⁰ kg |
| Length | `m` | 1 m |
| | `km` | 1 000 m |
| | `earthRadius` | 6 371 000 m (the mean radius) |
| | `jupiterRadius` | 71 492 000 m |
| | `solarRadius` | 695 700 000 m |
| | `au` | 149 597 870 700 m |
| Time | `ms` | 0.001 s |
| | `s` | 1 s |
| | `h` | 3 600 s |
| | `earthDay` | 86 400 s |
| | `julianYear` | 31 557 600 s |
| | `megayear` | 10⁶ `julianYear` |
| | `gigayear` | 10⁹ `julianYear` |
| Luminosity | `W` | 1 W |
| | `solarLuminosity` | 3.828 × 10²⁶ W |
| | `bolometricMagnitude` | `solarLuminosity` × 10^((4.74 − value) ÷ 2.5) |
| Temperature | `K` | 1 K |
| | `celsius` | 1 K, plus 273.15 K: SI = value + 273.15 |
| Pressure | `Pa` | 1 Pa |
| | `kPa` | 1 000 Pa |
| | `bar` | 100 000 Pa |
| | `atm` | 101 325 Pa |
| Magnetic field | `gauss` | 10⁻⁴ T |
| | `tesla` | 1 T |
| Mass rate | `kgPerS` | 1 kg s⁻¹ |
| | `solarMassPerYear` | `solarMass` ÷ `julianYear` |
| Density | `kgPerM3` | 1 kg m⁻³ |
| | `gPerCm3` | 1 000 kg m⁻³ |
| Acceleration | `mPerS2` | 1 m s⁻² |
| | `standardGravity` | 9.806 65 m s⁻² |
| Speed | `mPerS` | 1 m s⁻¹ |
| | `kmPerS` | 1 000 m s⁻¹ |

The masses are the IAU 2015 nominal GM values divided by G = 6.674 30 × 10⁻¹¹ m³ kg⁻¹ s⁻²; the solar and Jupiter radii and the solar luminosity are IAU 2015 nominal values, and Earth's is its mean radius, as the Astronomy module spec uses. Everything computed from quantities is for display only and is never stored, so clients need not agree on it to the last digit.

## Versioning

- The schemas in `schemas/` are versioned as one unit. Each release of the schemas has a semantic version (`major.minor.patch`), and the format before 1.0.0 is `0.0.x`. The current version is **0.0.9**. It makes moments independent of any calendar or world: every stored moment is an instant, whole SI seconds from t = 0 (a time point's `t`, the timeline's `span` `{ min, max }`, the cursors, a recurrence override's `expected`, a calendar's `epoch` and a body orbit's `epoch`), and each calendar counts the mean solar days of the world it is kept on. The timeline's `home` and the `localDay` unit are gone, `view.json` gains `display`, the display calendar of each view, and time differences gain `second`, `minute` and `hour` shifts. Earlier files aren't read. Version 0.0.8 adopted the [Astronomy module spec](../Astronomy%20module%20spec.md): a body has a `class` and `subtype` instead of a `kind`, the `system` kind is gone (each system's root is its central body, which holds the system's `age`), and values are stored in groups with their pins in edit order. Earlier files aren't read. Version 0.0.7 removed the timeline's `cycles` and `dayLengthMs`: a calendar names the `body` whose orbit is its year and the `satellite` whose synodic period is its month, and a day lasts the home world's solar day. Earlier files aren't read. Version 0.0.6 added the `body` entity in `bodies/`, the [quantities](#quantities) it stores, the timeline's optional `home` and a cycle's optional `body`, and the rule `body.cycle`; a 0.0.5 or 0.0.4 file is a valid 0.0.6 file, so their migrations are the identity. Version 0.0.5 added the timeline's optional `dayLengthMs`, the length of a day in physical time. Version 0.0.4 defines the wiki: article bodies get a Markdown dialect and [entity links](#entity-links), and an article with a subject loses its `title`, while a generic article gains `aliases`. Version 0.0.3 adopted [Calendars](./calendars.md): the timeline has a `span` and astronomical `cycles` instead of a primary calendar; calendars gain kinds, mean intercalation, year numbering and month ids; time differences gain `at` and the extended `nth`, and lose `lastValid`; bindings and recurrences name their `calendar`; recurrences keep detached overrides in a `detached` list; and the rules `calendar.eraUnresolved` and `recurrence.overrideDetached` are added. Version 0.0.2 added the format marker to `project.json`, required lowercase UUIDs, and added the rules `filter.cycle`, `person.deathBeforeBirth` and `recurrence.invalid`.
- Each entity file's header `version` is the schema version it was written against. One project MAY hold files at different versions while it is being upgraded.
- A reader MUST refuse to open a project that contains a file whose version is newer than the newest version it supports. It MUST NOT open such a project read-only, guess at it, or drop what it doesn't understand.
- A reader MUST migrate every file older than its newest supported version before using it. A writer MUST write every file at the newest version it supports.
- Until 1.0.0 the shape MAY change between versions without migrations. From 1.0.0, every version change MUST come with a migration from the previous version.

### Schema identifiers

- Until 1.0.0 the schemas use relative `$id`s, resolved against the `schemas/` folder.
- From 1.0.0, every schema's `$id` is the absolute URI `https://<base>/schemas/<major>.<minor>.<patch>/<path>`, where `<path>` is the file's path inside `schemas/` (such as `entities/event.schema.json`). The base is chosen at the 1.0.0 release.
- A released version's schema files never change. A fix is a new version, published under its own directory.
- Readers MUST bundle the schemas for every version they support, and MUST NOT fetch schemas over the network to validate a project.

## Validity

A project's problems fall into two classes.

### Fatal: the project does not open

A reader MUST refuse to open a project, and SHOULD report every offending file, if any of these hold:

- A root entity is missing, duplicated, or doesn't match its reference in `project.json`.
- An entity file is not valid UTF-8 or not valid JSON, or has duplicate keys.
- An entity file fails its schema, including an unknown `type` or an unknown field.
- A file is newer than the reader supports.
- Two entity files share a uuid.
- A file other than the allowed ones sits inside a typed folder.
- The timeline or its calendars can't be computed:
  - a uuid in timeline `calendars` names no calendar, or a calendar file is not listed there;
  - the timeline's `span` has `min` > `max`;
  - a calendar breaks a computability rule of [Calendars](./calendars.md#definition-and-validity): its months, weekdays, leap rules, bodies, its day (the world it is kept on has a mean solar day of at least a second), range, month lengths, intercalary order or alignment;
  - a local day that some calendar must compute (the day of every instant of the span, and every day of its range) falls outside −2³¹ + 1 to 2³¹ − 2, the days the engine can represent between its two sentinels.

A client MUST NOT write to a project it has refused to open.

### Warnings: the project opens

These problems can come from hand edits, merges or other clients. A reader MUST still open the project, and a writer that runs checks MUST record each problem as a warning entity with the rule id below. A reader that runs no checks MUST still keep the warning files it finds.

- A file whose name or folder doesn't match its header (`file.misplaced`).
- A reference to a uuid that doesn't exist or is of the wrong type, or a two-way link whose sides disagree (`reference.broken`).
- A loop in the place hierarchy (`place.cycle`), among bodies' parents (`body.cycle`) or among saved filters (`filter.cycle`).
- A cycle in the binding graph (`binding.cycle`), or a binding chain longer than `settings.chainLimit` (`binding.chainLimit`).
- Any other rule in the registry below.

[Checks](./checks.md) gives the exact condition and subjects of each.

Commands that would create any of these through an edit are refused by the engine as structural rules, as the Engine Boundary spec describes. The warnings only exist for files that arrive already broken.

## Warning rule registry

Warning files store their check's id in `rule`. The ids are part of the format: a writer MUST use these ids for these checks and MUST NOT write any other id. A warning's identity is `rule` plus `subjects`.

| Rule id | Check | Level |
| --- | --- | --- |
| [`file.misplaced`](./checks.md#filemisplaced) | A file's name or folder doesn't match its header | Undismissable |
| [`reference.broken`](./checks.md#referencebroken) | Broken reference or two-way link | Undismissable |
| [`place.cycle`](./checks.md#placecycle) | A loop in the place hierarchy | Undismissable |
| [`body.cycle`](./checks.md#bodycycle) | A loop among bodies' parents | Undismissable |
| [`filter.cycle`](./checks.md#filtercycle) | A loop among saved filters | Undismissable |
| [`binding.cycle`](./checks.md#bindingcycle) | A cycle in the binding graph | Undismissable |
| [`binding.chainLimit`](./checks.md#bindingchainlimit) | A binding chain longer than the chain limit | Undismissable |
| [`binding.invalidated`](./checks.md#bindinginvalidated) | Binding invalidated by a state change | Undismissable |
| [`event.invalid`](./checks.md#eventinvalid) | Event breaks the validity rules | Undismissable |
| [`calendar.eraUnresolved`](./checks.md#calendareraunresolved) | A named-era boundary has no exact start day | Dismissable |
| [`person.deathBeforeBirth`](./checks.md#persondeathbeforebirth) | Person dies before they are born | Undismissable |
| [`recurrence.invalid`](./checks.md#recurrenceinvalid) | Recurrence rule can't be expanded | Undismissable |
| [`recurrence.overrideOrphaned`](./checks.md#recurrenceoverrideorphaned) | Recurrence override that doesn't match its instance | Undismissable |
| [`recurrence.overrideDetached`](./checks.md#recurrenceoverridedetached) | Recurrence overrides detached by a rule edit, waiting to be reattached or deleted | Dismissable |
| [`relationship.endsBeforeStart`](./checks.md#relationshipendsbeforestart) | Relationship ends before it starts | Undismissable |
| [`relationship.invalidRoles`](./checks.md#relationshipinvalidroles) | Relationship has the wrong roles or participant count for its kind | Undismissable |
| [`participant.outsideLifetime`](./checks.md#participantoutsidelifetime) | Participant outside their lifetime (before birth or after death) | Dismissable |
| [`relationship.participantNotAlive`](./checks.md#relationshipparticipantnotalive) | Relationship participant not alive at its start | Dismissable |
| [`relationship.biologicalParentNotAtBirth`](./checks.md#relationshipbiologicalparentnotatbirth) | Biological parent relationship that does not start at the child's birth | Dismissable |
| [`relationship.parentageCycle`](./checks.md#relationshipparentagecycle) | Parentage cycle (a person is their own ancestor) | Dismissable |
| [`binding.rangeViolated`](./checks.md#bindingrangeviolated) | Binding range violated | Dismissable |

- The level belongs to the rule, not to the warning file. Projects can't change it yet.
- `dismissed` MUST be `false` on a warning whose rule is undismissable.
- Each check's exact condition and subjects are defined in [Checks](./checks.md), which is normative.

## Resolved questions

Recorded in the [decision log](../decisions.md):

- [Absolute schema `$id`s](../decisions.md#absolute-schema-ids): the form is fixed now; the base URL is chosen at 1.0.0.
- [A format marker](../decisions.md#a-format-marker): `"format": "lorebat"` in `project.json`.
- [Check conditions](../decisions.md#check-conditions): moved into [Checks](./checks.md).
- [Calendars](../decisions.md#calendars-specification): adopted as a normative part of the format, with the decisions it needed.
- [Entity link syntax](../decisions.md#entity-link-syntax), [Markdown dialect](../decisions.md#markdown-dialect) and [Article titles](../decisions.md#article-titles): the wiki's part of the format.
