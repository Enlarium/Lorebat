# Project layout

## Identity

- A project is exactly one folder, its **project folder**. A folder is a project if and only if it contains `project.json` at its root, and that file is a JSON object with `"type": "project"` and `"format": "lorebat"`.
- **Format marker.** `project.json` carries `"format": "lorebat"` right after its header. The name `project.json` is common to other tools, so the marker is what identifies a Lorebat project. A reader MUST check the marker before reading any other file. A folder without it is **not a Lorebat project**, which is distinct from an invalid one: the reader MUST NOT report schema or validity errors for it, and MUST NOT write to it.
- Projects have no global registry and no global identity. A project's `project.json` uuid identifies it only for display and diagnostics; clients MUST NOT rely on it being unique across projects.

## Isolation

- Every reference in a project MUST resolve to an entity in the same project folder. References MUST NOT cross projects.
- UUIDs MUST be unique within a project. They are not required to be unique across projects: a copied project folder is a separate, valid project that shares every UUID with its source.
- A client MUST NOT store any part of a project's data outside its project folder. It MUST NOT store client or application data (recent projects, window layout, client preferences that aren't about this project) inside it.
- A project folder need not be one the user can browse. It MAY live in storage private to the client, such as a browser's private file system, under the same rules.
- A client that holds several projects open at once MUST keep them fully independent: no change, undo step, cache or warning in one may affect another. The [architecture](../app/architecture.md#multiple-projects) describes how Lorebat does this.

## Folders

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

## Root entities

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

## Typed folders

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

## Other files

- Readers MUST ignore every entry whose name starts with `.` (such as `.git/` and `.gitignore`), at any depth.
- Readers MUST ignore files and folders at the root that are not listed above (a `README.md`, say). Writers MUST NOT create, change or delete them.
- Any other file inside a typed folder is invalid.
