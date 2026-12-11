# Project root entities

## Project (root, `project.json`)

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

## Timeline (root, `timeline.json`)

Model data only: the project's calendars and the span of its exact instants. No calendar is primary, and there is no home world: each calendar counts the days of the body it is kept on. See [Calendars](../calendars/timeline.md).

| Field | Type | Notes |
| --- | --- | --- |
| `calendars` | uuid[] | Every calendar of the project, for display, input and arithmetic. |
| `span` | `{ min, max }` | The exact instants, in seconds. Earlier is indeterminate past, later indeterminate future. Both between −(2⁵³ − 2) and 2⁵³ − 2. |

## Settings (root, `settings.json`)

The user's settings for this project. They apply to this project only; another open project has its own.

| Field | Type | Notes |
| --- | --- | --- |
| `defaultDeathState` | `"future"` \| `"unknown"` | The death state given to new people. |
| `chainLimit` | int ≥ 1 | Maximum binding chain length. |
| `snap` | bool | Cursors and dragged points snap to markers. |
| `locked` | bool | Strands scroll and zoom together. |

## View (root, `view.json`)

The saved view state shared by every viewport. Changing it doesn't enter undo history, but it is saved.

| Field | Type | Notes |
| --- | --- | --- |
| `cursors.current` | int | An instant. Always exact. |
| `cursors.inspection` | int \| null | An instant, or null when there is no inspection cursor. |
| `display` | `{ timeline, astronomy, wiki? }` | Each view's display calendar (the wiki uses the timeline's while `wiki` is absent): a calendar uuid, or null for the counter, time since t = 0 in SI units. One that names no calendar of the timeline shows the counter. Deleting a calendar resets the views showing it to null. |
| `globalFilter` | FilterExpr \| null | |
| `strands` | `{ filter: FilterExpr \| null }`[] | 1–4, in display order. |

Purely transient presentation state (zoom, scroll, selection) is not stored here, and editor-wide preferences that are not about a project are never stored in a project.

## Wiki (root, `wiki.json`)

| Field | Type | Notes |
| --- | --- | --- |
| `home` | uuid (article) | The page the wiki opens on. A new project creates it. |
| `header` | uuid? (article) | Its body is shown above every article. |
| `sidebar` | uuid? (article) | Its body is shown beside every article, usually as navigation links. |

All three are ordinary articles, normally generic ones. The [wiki pages](../../wiki/pages.md#page-anatomy) document describes how they are shown.
