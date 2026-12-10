# Engine Boundary — Design Spec

Dec 7, 2026 · @Xav

## Overview

This spec defines where the engine ends and the display begins: what each side owns, what crosses between them, and the conventions that let hot paths move to WASM later. It assumes the model in the [Timeline System design spec](./timeline-system.md) and the [data model](../format/data-model.md). The UI framework, editing interactions and viewport layouts are left to their own discussions; nothing here depends on them.

- **The engine runs in a Web Worker.** The UI talks to it only through asynchronous messages of plain data.
- **The engine is thick.** It owns the project in memory, every change to it, undo and redo, cascades, warnings, derived indexes and the queries that feed each viewport.
- **The UI is thin.** It owns presentation state (zoom, scroll, selection, hover, open dialogs, gestures in progress) and nothing that is saved in the project, except through the engine.
- **Framework-agnostic.** The boundary is a message protocol, so any UI framework can sit on top of it.
- **One engine per project.** The editor can have many projects open at once, and each gets its own engine, storage adapter and client. Nothing done in one project reaches another.

## Layers

Dependencies point one way, from the UI down to the engine. No layer reaches into one above it.

| Layer | Runs on | Owns | Never touches |
| --- | --- | --- | --- |
| Engine | Worker | Project model, commands, history, rules and warnings, derived indexes, queries, serialization and migrations | The DOM, file handles |
| Storage adapter | Main thread | The project's directory handle, permission prompts, reading and writing files | What the files mean |
| Client | Main thread | A typed, async proxy for the engine: request ids, subscriptions, dropping stale results | Model logic |
| UI | Main thread | Presentation state and rendering | Project data, except through the client |

The engine, storage adapter and client are created once **per open project**; only the UI and the app shell around it exist once. See [Multiple projects](#multiple-projects).

Two further pieces are shared:

- **Protocol:** the types of every message, command, query and result. Types only, no code.
- **Pure leaf modules:** stateless functions the UI may import directly for latency-sensitive work: calendar conversion and formatting, time-point comparison, and time-difference display. They are the same code the engine uses, take everything they need as arguments, and never hold project state.

## Storage

The engine never sees a file handle. It sees files only as `{ path, bytes }`: a path relative to the project folder and the file's raw contents as a `Uint8Array`, transferred rather than copied. The engine decodes them with `TextDecoder("utf-8", { fatal: true })`, so it can enforce the format's encoding rules (valid UTF-8, no byte-order mark) itself; text decoded on the main thread would already have lost that information.

### Opening a project

1. The storage adapter asks for the folder and reads `project.json`. If it lacks the [format marker](../format/specification.md#identity), the adapter reports "not a Lorebat project" and stops. Nothing is sent to an engine, and nothing is written.
2. The adapter starts a worker, sends `project.open.begin`, and then reads the remaining files and sends them in `project.open.files` messages of about 8 MB each, transferring the buffers. It ends with `project.open.end`, which returns the load summary. Files are only buffered until `project.open.end`; the engine does nothing else while an open is in progress, and any other request gets `notOpen`.
3. The engine parses each file, migrates it from its own schema version, validates it against `schemas/`, and checks that its folder matches its header `type`.
4. It checks every reference and two-way link, builds the derived indexes (event → relationships, place descendants, person lifetimes, the binding graph) and compiles the calendars.
5. It runs every [check](../format/checks.md), creating or updating warning entities, and returns a load summary: entity counts, files migrated, and the warnings raised.

Problems found on load raise warnings rather than failing the open, as the timeline spec requires. Only the fatal problems listed in the [Project Format specification](../format/specification.md#validity) fail it: unreadable JSON, a missing root entity, a file that fails its schema or is newer than the engine supports, a duplicate uuid, or calendars that can't be computed. The open then returns an `invalidProject` error listing every problem, and the engine stays closed.

A worker accepts one open sequence in its lifetime. `project.close` flushes nothing by itself: the adapter first writes any pending batch, then sends `project.close`, and then terminates the worker.

### Multiple projects

A project is not a singleton of the editor. The user can open several projects, from any locations, and work on them side by side.

- **One worker per project.** Opening a project starts a new engine worker, a new storage adapter holding that project's directory handle, and a new client bound to both. Each project has its own revision counter, history, subscriptions, dirty set, warnings and derived indexes.
- **No shared state.** The engine has no module-level mutable state; everything hangs off the project it opened. Pure leaf modules and kernels are stateless, so sharing their code is safe. Compiled calendars and other caches belong to one project's engine.
- **No cross-project references.** UUIDs are unique only within a project. Two open projects may hold the same UUIDs (one folder copied from the other) without conflict, since no lookup ever crosses a project.
- **App-level data stays out of projects.** The app shell keeps the list of recent projects, their stored directory handles (in IndexedDB) and the window layout. It never writes these into a project folder, and no engine ever reads them. A project's own settings and view state live in its `settings.json` and `view.json`.
- **Closing** a project flushes its pending writes, sends `project.close` and terminates its worker. Other projects are unaffected.
- **The same folder twice.** The app shell refuses to open a folder that is already open, and focuses the existing one instead, since two engines writing one folder would overwrite each other. See [Detecting the same folder](#detecting-the-same-folder).

### Detecting the same folder

- **Within a tab,** the app shell compares a new root handle against every open project's handle with `isSameEntry`.
- **Across tabs,** each tab announces its open projects' handles on a `BroadcastChannel` (handles are structured-cloneable). A tab asks the others before opening a folder, and they compare with `isSameEntry` too. The check and the open run under one Web Locks API lock (`lorebat:open`), so two tabs can't race through it.
- **Nested folders.** A folder inside an open project, or one containing it, is found with `resolve()`. It is allowed: readers ignore unknown root folders, so neither project sees the other's files. The one exception is a folder inside an open project's typed folder, which is refused, since it would make that project fatal.
- **Residual risk.** One folder reached through two different paths (a symlink, say) may not compare equal. This is accepted. [External changes](#external-changes) are the backstop: the second engine's writes show up as outside changes to the first.
- **No lock file.** The format is closed, so no marker can be written into the folder.

### Saving

- **Canonical serialization lives in the engine,** since it is pure: header first, then fields in schema order, pretty-printed, encoded to UTF-8.
- Each committed transaction marks the entities it touched as dirty. The engine turns dirty entities into a **write batch**: files to write (`{ path, bytes }`, transferred) and paths to delete. Migrated files are dirty from the moment they load.
- The storage adapter writes the batch and reports back which paths succeeded. Failed writes stay dirty.
- The engine pushes a `dirty` notice after each commit that dirties something. The adapter requests a batch whenever its autosave policy says to.

### Autosave

The project is saved automatically. Long-term history comes from git, so silent saving loses nothing the user can't get back.

- **Debounced.** The adapter flushes 1 s after the last `dirty` notice, and never later than 10 s after the first unsaved one, so continuous editing still saves.
- **Explicit.** Ctrl+S (Cmd+S) flushes at once. It is never needed, but it is there for users who expect it.
- **Lifecycle.** Pending writes flush when the tab becomes hidden (`visibilitychange`), and before a project is closed. If a flush fails, the UI shows that the project has unsaved changes, and `beforeunload` asks before leaving.
- **One batch at a time.** A flush that starts while another is writing waits for it, so writes never interleave.
- **Feedback.** The UI shows a small saved, saving or unsaved indicator per project, driven by the `dirty` notice and the adapter's write results.

### External changes

Another program may change the folder while it is open: a git checkout or pull, a text editor, a sync tool. The app doesn't merge. It detects the change and lets the user choose.

- **Snapshot.** The adapter records each file's `lastModified` and size when it reads or writes it, and the list of files in each folder.
- **When it checks:** when the window regains focus, and before every write batch. It compares the snapshot with the folder as it is now.
- **On a difference,** the adapter pauses saving and the UI offers two choices:
  - **Reload:** close the engine and open the folder again. Session history and unsaved changes are lost, and the prompt says so.
  - **Overwrite:** write the session's state over the outside changes. Only dirty files are written, so files changed outside but not edited in the session keep their outside version. The prompt says this may leave the project mixed.
- **Later:** `FileSystemObserver` can replace polling on focus, behind the same flow.

## Protocol

### Plain data

Every argument and every result is plain data: values that survive both JSON and structured clone, plus typed arrays for bulk numeric results. No classes, functions, `Map`s, `Set`s or `Date`s cross the boundary. UUIDs cross as strings, and days as integers.

### Messages

| Direction | Message | Shape |
| --- | --- | --- |
| UI → engine | Command | `{ id, kind: "command", name, args }` |
| UI → engine | Query | `{ id, kind: "query", name, args }` |
| UI → engine | Subscribe | `{ id, kind: "subscribe", name, args }` |
| UI → engine | Resubscribe | `{ id, kind: "resubscribe", sub, args }` |
| UI → engine | Unsubscribe | `{ id, kind: "unsubscribe", sub }` |
| Engine → UI | Response | `{ id, ok: true, result }` or `{ id, ok: false, error }` |
| Engine → UI | Push | `{ sub, revision, result }` |
| Engine → UI | Notice | `{ notice: "dirty" \| "warnings", ... }` |

- **Revision.** A counter that every committed transaction increments. Every result carries the revision it was computed at. The client drops any result older than one it has already shown for the same subscription.
- **Ordering.** The engine handles requests one at a time, in arrival order. A query sent after a command sees that command's result.
- **Plain data except bulk files.** File contents cross as transferred `Uint8Array`s (opening and write batches), so large projects are never copied or held as strings twice.
- **Errors** are `{ code, message, data? }` with a fixed set of codes (`unknownEntity`, `invalidArgs`, `notOpen`, `notAProject`, `invalidProject`, `unsupportedVersion`, `staleToken`, `internal`, …). `notAProject` means the folder lacks the format marker, and nothing in it was judged. `invalidProject` lists every fatal problem. `unsupportedVersion` is for a file newer than the engine supports, which the user fixes by updating the app rather than the project. The engine never lets an exception escape as an untyped string.

## Commands

A command is the only way to change the project.

### Intent, not patches

Commands describe what the user meant, not which fields change: `event.setStart`, `person.create`, `relationship.create`, `relationship.setBound`, `binding.add`, `place.addParent`, `recurrence.materialize`, `recurrence.reattachOverride`, `recurrence.deleteDetached`, `calendar.create`, `calendar.edit`, `calendar.delete`, `timeline.setSpan`, `event.create`, `event.setName`, `event.setDetails`, `event.delete`, for astronomy `body.create`, `body.edit`, `body.setParent`, `body.delete`, for views `view.setDisplay`, and for the wiki `article.create`, `article.setBody`, `article.setTitle`, `article.setAliases`, `article.setSubject`, `article.delete`, `wiki.setHome`, `wiki.setHeader`, `wiki.setSidebar`. The engine works out the consequences: cascading moving bindings, creating a birth event with a new person, clearing relationship bounds, re-snapping aligned calendars and recurrences, re-evaluating warnings.

One command is one **transaction**, and one transaction is one undo step. A cascade that moves a whole chain of bound points is therefore undone in one step, as the timeline spec requires.

### Results

| Result | Meaning |
| --- | --- |
| `committed { revision, created, changed, deleted, warnings }` | Applied. Lists the entity ids affected and the warnings raised, updated or cleared. |
| `needsConfirmation { token, prompt }` | Not applied yet; the user must confirm a consequence. |
| `rejected { reason, rule?, explanation, subjects }` | Refused: a rule at Block level, or a structural rule (a binding cycle, a place loop, a chain over the limit, a move binding on a non-exact point). |

### Confirmation

Many changes in the timeline spec happen "after confirmation". They all use one two-phase pattern:

1. The UI sends the command.
2. If it has a consequence that needs confirming, the engine applies nothing and returns `needsConfirmation` with a `prompt`: a `kind` and the entity ids involved.
3. The UI shows the prompt in its own way. If the user agrees, it resends the same command with the `token`. If the user picks between options, the chosen option goes with it.

A token is valid only at the revision that issued it; after any other commit it is `staleToken`, and the UI sends the command again.

| Prompt kind | Raised by | Options |
| --- | --- | --- |
| `createStubs` | Committing an event that names people or places that don't exist | Confirm |
| `clearBounds` | Deleting an event that bounds relationships or begins a named era (lists them) | Confirm |
| `replaceBirthDeath` | Creating a birth or death for a person who already has one | Replace, cancel |
| `shrinkRange` | A calendar edit, a body change that moves calendars, or a span change, that leaves exact points outside the timeline's span | Convert to indeterminate, cancel |
| `orphanArticle` | Deleting a person, place, event or reserved entity that has an article | Delete article, keep as generic, cancel |
| `removeParticipant` | Deleting a generic article that is an event or relationship participant (lists them) | Confirm |
| `clearWikiRole` | Deleting the article `wiki.json` names as `header` or `sidebar` | Confirm |
| `deleteSubtree` | Deleting a body that other bodies orbit (lists them) | Delete them all, cancel |

Deleting the article that `wiki.json` names as `home` is `rejected`: another article must become home first.

The engine decides that a confirmation is needed and what it affects; the UI decides how to ask. The choice between **keep moments** and **keep labels** on a calendar edit is not a confirmation: it is an argument of `calendar.edit`, and an optional one of the body commands, since the user picks it as part of the edit. A body change that moves a calendar's day is a calendar edit of that calendar, and one that moves a year or month is a calendar edit of every mean calendar that follows them ([Calendars](../format/calendars.md#editing-a-calendar)); without a mode it is rejected with `needsMode`, and the client asks and sends it again.

### History

- The engine keeps an inverse patch for each transaction. `history.undo` and `history.redo` are commands, and each returns a `committed` result like any other.
- History is for the session only and is cleared on open. Long-term history comes from git.
- **View-state commands** don't enter history: moving a cursor, changing strands and their filters (both in `view.json`), toggling snapping or strand lock (in `settings.json`), and dismissing a warning. They are still saved to the project, so they persist; they just can't be undone with Ctrl+Z.
- **Settings commands** that change behaviour, such as `settings.setChainLimit` or `settings.setDefaultDeathState`, do enter history, since they can raise or clear warnings and reject bindings.

## Queries

A query reads the project and changes nothing. Each is a pure function of the project at a revision and its arguments.

### Catalog

| Query | Arguments | Returns |
| --- | --- | --- |
| `timeline.window` | `from`, `to` (instants), `globalFilter`, `strands[]` (each with its filter and `expanded` ranges), `resolution` (seconds), `minClusterSize` | Per strand: exact markers, bounded ranges with middle ticks, indeterminate arrows, sub-column assignments, clusters, the count of events shown and of matching unknowns. For the whole window: snap targets. |
| `calendar.ticks` | `calendar`, `from`, `to`, `granularity` | Labelled ticks for the date columns, in one batch. |
| `calendar.compiled` | `calendar` | The calendar's compiled tables and its clock (`epoch`, `dayNs`), for the pure leaf modules on the UI side. |
| `calendar.preview` | `draft`, `calendar?` | A draft calendar compiled without storing it, or the problems that stop it: the calendar editor's live check and year preview. |
| `point.display` | A point or point reference, the reference instant, the `calendar` the view shows | Absolute and relative strings; an age or age range where it applies, counted in that calendar. |
| `relationships.at` | `day`, optionally people | Each relationship's yes, no or maybe, and its effective end and why (end event or death). |
| `familyTree.at` | `day`, root person | The relationship graph around the root as it stands at the day. Its shape is for the family tree discussion. |
| `warnings.list` | Filter, search text | Active warnings, with rule, level, subjects and dismissal. |
| `unknowns.list` | Filter, search text | Events with an unknown start or end; relationships with no start bound. |
| `entity.get` | One or more UUIDs | The entities as stored, plus derived fields such as an event's relationships. |
| `search` | Text, entity types, limit | Matching entities by name, title, alias and article text, ranked as in [Wiki: Search](./wiki.md#search). Also serves link autocomplete. |
| `article.page` | An article or a subject entity, the reference day, the `calendar` the view shows | Title, aliases, body, every entity link in the body resolved to its type and display name (or missing), the structured panel with its marks at the day, and backlinks. A subject with no article gives a virtual page with no body. |
| `article.backlinks` | An article or entity | The articles whose bodies link to it. |
| `article.list` | Sort, entity types | Every page: articles, and named entities without one. |
| `astronomy.info` | None | Every system and body: given values, derived values in SI units, satellites, depth and warnings ([Astronomy](./astronomy.md)). Positions, skies, distances and eclipses take instants in SI seconds. |
| `astronomy.positions` | `system`, `day` (fractions allowed) | Each body's position in the system's frame, with its orbit as a path, for the orrery. |
| `astronomy.distance` | `a`, `b`, `day`, `span?` | Their distance on the day, its least and greatest over the span, and their synodic period. |

- **Layout work done in days lives in the engine.** Sub-columns for overlapping spans and clusters for dense periods depend only on days and on `resolution`: the fewest days between two markers that the UI can draw apart at its current zoom. The UI turns days into pixels.
- **Clustering.** Markers closer than `resolution` days are grouped. A group of at least `minClusterSize` events (default 2) becomes one cluster, identified by the span of days it covers, so it needs no id. Clicking a cluster adds its span to the strand's `expanded` ranges, which the UI keeps as presentation state and sends with the query. Inside an expanded range, nothing is clustered and markers are spread over sub-columns. Zooming in expands clusters naturally, as `resolution` shrinks.
- **Filters** are evaluated in the engine, with the place hierarchy and the participants that relationships lend to their bounding events.

### Subscriptions

The UI subscribes to a query with its arguments. The engine runs it at once, then again after every commit, and pushes the result only if it changed. Changing a subscription's arguments (scrolling the window, say) is a `resubscribe` with the new arguments, which keeps the subscription id.

Re-running every live subscription after each commit is the starting point. Tracking which entities each query read, and re-running only those it touched, can come later behind the same protocol.

- **Trigger:** add dependency tracking when the 95th-percentile time from a commit to its last push exceeds **50 ms** on the benchmark project.
- **Benchmark project:** a generated fixture with 10,000 events, 2,000 people, 3,000 relationships, 1,000 bindings in chains up to the default chain limit, 200 recurrences, and 4 strands with filters open over a window of a few hundred years. It lives with the engine's tests, and CI records the timing on every change to the engine.

### Gestures stay local

A message round trip per pointer move would make dragging feel slow, so gestures run on the UI side and commit once.

- **Dragging a cursor:** the UI moves its own copy, formats the date box with the pure calendar module on `calendar.compiled`, and snaps to the snap targets of the current `timeline.window`. On release it sends one `cursor.set`.
- **Dragging a point:** the same, ending in one `event.setStart` or `event.setEnd`. The engine then cascades and validates, and the subscriptions show the result.
- **Typing in an article:** the UI keeps the body locally and sends one `article.setBody` when the user pauses for 1 s, leaves the editor, or presses Ctrl+S ([Wiki: Commits](./wiki.md#commits)).

## Engine internals

Inside the worker, the engine is split into a host and kernels, so that kernels can move to WASM one at a time.

| Part | Language | Contents |
| --- | --- | --- |
| Host | TypeScript, always | The entity store, JSON parsing and serialization, migrations, commands, history, rules and warnings, query assembly |
| Kernels | TypeScript now; WASM where it pays | Calendar tables and conversion; time-difference evaluation; the binding graph (cycle check, cascade, chain limit); recurrence expansion; interval packing and clustering; the place hierarchy's cycle check and descendants |

### Kernel conventions

- **Numbers in, numbers out.** Kernel inputs and outputs are numbers and typed arrays only. No strings, and no JS objects built inside hot loops. A kernel reports failure with a status code, not an exception.
- **Days are 32-bit integers.** Indeterminate values are sentinels: past is −2³¹ and future is 2³¹−1, so they sort outside every real day with a plain comparison. Validation rejects a timeline span, or a calendar range, whose days would not fit between them.
- **Time points pack as `(kind, lo, hi)`.** Kind is exact, indeterminate, bounded or unknown. Exact sets lo and hi to its day; indeterminate to its sentinel; bounded to its endpoints. Unknown is never passed to a kernel that orders points.
- **Entities are handles.** On load the host gives every entity a dense 32-bit handle and keeps the UUID mapping. Kernels see only handles; UUIDs never cross into them.
- **Compiled forms.** A calendar compiles to typed arrays: for every year with a day in the timeline span or the calendar's range, plus the year after, the day it starts on and its `monthsBefore`, and month lengths per year ([Calendars](../format/calendars.md#day-and-date-conversion)). Mean intercalation is computed in exact 64-bit integers, never in floating point. A TimeDifference compiles to an `Int32Array` of opcodes and operands. Both are rebuilt when their source changes.
- **Synchronous and worker-only.** Kernels are plain synchronous calls from the host. WASM modules are only ever loaded inside the worker. The pure leaf modules the UI imports use the TypeScript versions.

### Conformance

Each kernel has a golden-vector suite: JSON files of inputs and expected outputs. The TypeScript reference and any WASM version must both pass it, so a kernel can be swapped for WASM, or back, without changing its interface or the host.

## Module layout

For when code starts:

```
protocol/            message, command, query and result types
engine/
  kernels/           pure numeric code, one folder per kernel
  model/             entity store, handles, derived indexes
  commands/          one module per command
  queries/           one module per query
  rules/             checks and enforcement levels
  io/                parsing, serialization, migrations, schema validation
  worker.ts          message loop
client/              typed proxy and subscriptions
storage-fsa/         File System Access adapter
ui/                  viewports
```

Import rules are enforced by TypeScript project references and a lint rule, not by convention:

- `engine` imports only `protocol`.
- `client` and `storage-fsa` import only `protocol`.
- `ui` imports `client`, `protocol` and the pure leaf modules (`engine/kernels/calendar`, time-point comparison, time-difference display and the entity-link parser), never the rest of `engine`.

## Walkthroughs

### Opening a project

The UI asks the storage adapter to open a folder. The adapter checks the format marker, then streams every file to a new worker in `project.open.files` chunks between `project.open.begin` and `project.open.end`. The engine loads, migrates, validates and indexes, raises warnings for broken references, and returns the summary. The UI subscribes to `timeline.window` for the visible range, to `warnings.list` and to `unknowns.list`, and draws the pushes as they arrive.

### Dragging the inspection cursor

On pointer down the UI starts a local gesture. Each move converts the pointer to a day, snaps it to the window's snap targets if snapping is on, and formats the date box and relative column with the pure calendar module. No messages are sent. On release the UI sends `cursor.set { cursor: "inspection", day }`. It is view state, so it commits without entering history; the engine marks `view.json` dirty, and the subscriptions that depend on the reference day (relative display, `relationships.at`) push new results.

### Moving a wedding

A wedding ends a betrothal and starts a marriage, and a move binding ties a feast to it. The user drags the wedding's start and releases. The UI sends `event.setStart`. In one transaction the engine updates the event, cascades the move binding to the feast, re-checks the warn bindings the feast now breaks, and re-evaluates both relationships, whose dates move with the event because their bounds point at it. It returns `committed`, listing the wedding and the feast as changed and any new warnings. `history.undo` reverses all of it in one step.

### Deleting an event that bounds relationships

The UI sends `event.delete`. The engine finds two relationships bounded by the event and returns `needsConfirmation` with kind `clearBounds`, listing them. The UI shows them and the user confirms. The UI resends `event.delete` with the token, and the engine deletes the event, clears the two bounds (moving any relationship left with no start to the unknowns list) and commits.

## Resolved questions

Recorded in the [decision log](../decisions.md):

- [Autosave policy](../decisions.md#autosave-policy): debounced autosave plus Ctrl+S. See [Autosave](#autosave).
- [Files changed outside the app](../decisions.md#files-changed-outside-the-app): detect on focus and before writes; reload or overwrite. See [External changes](#external-changes).
- [Subscription dependency tracking](../decisions.md#subscription-dependency-tracking): re-run everything until a measured budget is exceeded.
- [Clustering parameters](../decisions.md#clustering-parameters): `resolution`, `minClusterSize` and per-strand `expanded` ranges.
- [Detecting the same folder twice](../decisions.md#detecting-the-same-folder-twice): `isSameEntry` across tabs, under a Web Lock. See [Detecting the same folder](#detecting-the-same-folder).
- [Very large projects](../decisions.md#very-large-projects): files cross as transferred bytes, in chunks.
