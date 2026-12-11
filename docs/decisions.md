# Decision log

The open questions and proposals from the design documents, with their resolutions. Each entry links to where it was applied. Newest decisions go at the end of their section.

## Data model

### Category and tag registries

*Dec 7, 2026 · [data model](./format/data-model.md)*

- **Question.** Should categories and tags have a registry entity, or stay derived from events?
- **Decision.** No registry in the MVP. The category and tag lists are derived from the events that use them, and a name that no event uses disappears.
- **Why.** A registry only adds colour and order, which the MVP doesn't need. Derived lists can't drift from the data, and leaving the registry out keeps the closed format smaller.
- **Later.** If colours or ordering are wanted, a later version adds one root entity, `taxonomy.json`, holding per-category and per-tag display data keyed by name. Events keep storing names, so no migration of events is needed.

### Approximate-entry metadata

*Dec 7, 2026 · [data model](./format/data-model.md#timepoint)*

- **Question.** Should a bounded point remember that it was entered as "midpoint ± radius"?
- **Decision.** No. Bounded points stay `{ start, end }`.
- **Why.** The range is what every comparison, binding and display uses. A stored entry form would be a second source of truth that drifts when either endpoint is edited.
- **Consequence.** When a span is symmetric in one calendar unit, the editor MAY show it as "midpoint ± radius" again, computed with the pure calendar module. Otherwise it shows the range. Re-editing an asymmetric span starts from its endpoints.

## Project format

### Absolute schema `$id`s

*Dec 7, 2026 · [specification](./format/specification.md#schema-identifiers)*

- **Question.** The schemas use relative `$id`s. How should other clients resolve them once the format is published?
- **Decision.** Fix the form now and choose the host at 1.0.0. From 1.0.0 every `$id` is `https://<base>/schemas/<major>.<minor>.<patch>/<path>`, and each released directory is immutable. Until then, `$id`s stay relative. Readers bundle the schemas and never fetch them to validate.
- **Why.** There is no public home yet, and pre-1.0 versions can change without migrations. Versioned, immutable paths let a client validate old files exactly. Bundling keeps a local-first tool working offline.

### A format marker

*Dec 7, 2026 · [specification](./format/specification.md#identity), [`project.schema.json`](../schemas/entities/project.schema.json)*

- **Question.** Should `project.json` carry an explicit format name?
- **Decision.** Yes. `project.json` has a required `"format": "lorebat"` right after its header. A reader checks it before reading anything else. A folder without it is "not a Lorebat project", which is distinct from an invalid project.
- **Why.** `project.json` is a common file name (old .NET Core projects used it), so the file name alone can misidentify a folder. A marker lets a client tell "not ours" from "ours but broken", and the second case must never be written to.
- **Versioning.** The format moves to 0.0.2. Before 1.0.0 no migration is required.

### Lowercase UUIDs

*Dec 7, 2026 · [specification](./format/specification.md#canonical-form), [`uuid.schema.json`](../schemas/common/uuid.schema.json)*

- **Question.** Canonical form writes UUIDs in lowercase, but the schema accepted uppercase. Must readers treat `ABC…` and `abc…` as the same entity?
- **Decision.** No. The schema accepts only lowercase UUIDs, so an uppercase one makes its file fail validation, which is fatal.
- **Why.** Accepting both would mean case-folding every reference, file-name match and warning subject, and one forgotten comparison becomes a broken link. Pre-1.0, tightening costs nothing.

### Check conditions

*Dec 7, 2026 · [Checks](./format/checks.md)*

- **Question.** The check conditions lived in the Timeline spec, in prose. How do two clients agree on when a warning exists?
- **Decision.** [Checks](./format/checks.md) is a new normative part of the format. It defines the warning lifecycle, three-valued comparison over time points, and the exact condition and subjects of every rule. The Timeline spec now points to it.
- **Clarifications made while writing it:**
  - A binding names one **inner value** of each point, a single day or sentinel. Maybe results in bindings therefore come only from sentinels. Spans are compared as whole points only through relationship Bounds and lifetimes.
  - A **reversed binding range** fires `binding.rangeViolated`, since no dependent can satisfy it.
  - **Two `move` bindings** on one dependent point fire `binding.invalidated` on each.
  - Lent participants are not double-counted: an event that starts a relationship is checked by `relationship.participantNotAlive`, not also by `participant.outsideLifetime`.
  - The **child in a `parent` relationship** must be a person; the parent may be any participant type, such as a deity's article.
  - **Recurrence materialization** is a two-way link (override `event` ↔ event `recurrence`), checked by `reference.broken`.
  - **Calendar computability** is spelled out in the fatal list: missing calendars, negative month lengths, empty years, and an `epochWeekday` out of range.
- **New rules**, where no existing rule fit:
  - `person.deathBeforeBirth` (undismissable): a person whose death ends before their birth starts. `participant.outsideLifetime` excludes a person's own birth and death, so nothing else caught it.
  - `filter.cycle` (undismissable): saved filters that refer to each other in a loop would never finish evaluating.
  - `recurrence.invalid` (undismissable): a recurrence that can't be expanded (start out of range, an unusable time difference after a calendar edit). `recurrence.overrideOrphaned` assumes the rule itself expands.

### Calendars specification

*Dec 7, 2026 · [Calendars](./format/calendars.md), [specification](./format/specification.md#versioning), [`timeline.schema.json`](../schemas/entities/timeline.schema.json), [`calendar.schema.json`](../schemas/entities/calendar.schema.json)*

- **Question.** Calendar arithmetic lived in the Timeline spec as prose, with a primary calendar and only explicit leap rules. How do two clients agree on every date, weekday and time difference, and how are lunar and lunisolar calendars modelled?
- **Decision.** [Calendars](./format/calendars.md) is a new normative part of the format, with golden vectors. The format moves to 0.0.3.
  - **No primary calendar.** The timeline owns a `span`, `minDay` to `maxDay`, which defines indeterminate past and future. Every calendar is an equal view onto it.
  - **Astronomical cycles.** The timeline holds solar and lunar `cycles`. Calendars use explicit leap rules (`rules`) or derive their structure from the cycles' mean lengths (`mean`), as solar, lunar or lunisolar calendars.
  - **Month ids.** Months, leap rules, `leapMonth` and `at` name months by a permanent id, so renames and reorders never break them and keep-labels edits match months across an edit.
  - **Year numbering.** Years stay astronomical in storage. `yearNumbering` shows them as two eras or as named eras that begin at events.
  - **Time differences.** `at(month, day)` replaces `lastValid`. `nth` counts days, weekdays, weeks and months within a month or year. `fit` (`full` or `partial`) defines "nth week". `onMiss` decides whether a clamped `nth` counts as missed.
  - **Weekdays.** `epochWeekday` is the weekday of `epochDay`. The earlier formula was right only when `epochDay` is 0.
- **Decisions made while adopting it:**
  - **The named calendar is stored on the owner.** Bindings and recurrences carry a `calendar`, which is null when their differences use only days. A null or broken calendar that a difference needs makes it unusable.
  - **Exact decimals are stored as integers** in billionths of a day (`lengthNano`, `epochNano`, `phaseNano`), because canonical form allows only integers. A cycle's epoch is split into `epochDay` and `epochNano`, so every stored number stays below 2⁵³ and JSON readers parse it exactly.
  - **Cycles and months have UUID ids**, never reused, as the rest of the format does.
  - **Keep labels re-snaps aligned calendars.** The other calendars' `epochDay`s are mapped, except calendars with `mean` intercalation and `align: cycles`, which are re-snapped forward from the mapped day so they stay on a cycle instant.
  - **A broken alignment is fatal.** A calendar with `align: cycles` whose `epochDay` holds no instant of its governing cycle has no phase, so it can't be computed.
  - **`calendar.eraUnresolved` is dismissable.** Its subjects are the calendar and the event. A missing boundary event is `reference.broken` instead. Deleting a boundary event asks for confirmation, like relationship bounds.
  - **`fit` has no default** and is written only for weeks. `nth` over months always counts within the year.
  - **Detached overrides go in a separate list.** A recurrence keeps them in `detached`, with no index, in ascending `expectedDay`, and raises the dismissable `recurrence.overrideDetached` while any remain. A detached materialized event keeps `recurrence: { rule }` without an `index`. Renumbering reattaches one automatically when an instance again starts on its `expectedDay`. `recurrence.overrideOrphaned` now covers only indexed overrides that don't match, which the editor never writes.
  - **A recurrence whose `start` is off its period 0**, or whose instance 0 is missing, fires `recurrence.invalid`. The editor re-snaps such edits in the same command, so only files from outside reach it.
- **Why.** Calendar arithmetic decides where bindings and recurrences land, which is stored data, so it must be exact and shared by every client. Taking the span away from any one calendar lets calendars be added, edited or removed without moving the edges of time.
- **Still open.** Leap months placed by the sky (Chinese-style solar terms), recorded under [Open questions](./format/calendars.md#open-questions).

### Entity link syntax

*Dec 7, 2026 · [specification](./format/specification.md#entity-links), [wiki](./design/wiki.md#links-in-the-rendered-body)*

- **Question.** Links are parsed from article bodies, but no syntax was defined, and the fixture linked by name (`[[Valehold]]`). How are body links written?
- **Decision.** `[[<uuid>]]` or `[[<uuid>|<label>]]`. With no label, the target's current display name is shown. The editor autocompletes names into uuids and shows the uuids folded to names in the source.
- **Why.** Links by name break on rename and are ambiguous when names repeat, which is what uuids exist to prevent. A label-less form lets renames flow into prose; a label covers inflection ("the Vale"). A standard `[label](lorebat:uuid)` link would always store the label, so it would go stale.
- **Details.** The uuid is lowercase. The label is plain text up to the next `]]`, on one line. `[[` is literal inside code and when escaped as `\[[`. Malformed links are literal text. Links may point to any entity type, and a link to a missing uuid raises no warning.

### Markdown dialect

*Dec 7, 2026 · [specification](./format/specification.md#markdown-dialect)*

- **Question.** Which Markdown do bodies use, and can they hold HTML or images?
- **Decision.** GitHub Flavored Markdown. Raw HTML is shown as literal text. Images may only point to external `http(s)` URLs; the project folder holds no image files.
- **Why.** GFM has a full spec, so two clients render the same way, and it has tables. Without HTML there is nothing to sanitize and nothing that renders differently between clients.
- **Later.** Local images would add an `assets/` folder with its own layout and orphan rules, in a later format version.

### Article titles

*Dec 7, 2026 · [data model](./format/data-model.md#article), [`article.schema.json`](../schemas/entities/article.schema.json)*

- **Question.** An article's `title` overrode its subject's `name`, while `name` was also called the source of truth for the title. Which wins?
- **Decision.** The name. An article with a subject has no `title` or `aliases`. A generic article requires a `title` and may have `aliases`, so generic entities are found by search like named ones. The format moves to 0.0.4.
- **Why.** Two names for one thing drift apart, and every link, search result and participant list would have to choose between them.

## Wiki

### Deleting an article's subject

*Dec 7, 2026 · [wiki](./design/wiki.md#deleting), [engine boundary](./design/engine-boundary.md#confirmation)*

- **Question.** What happens to an article when its person, place, event or reserved entity is deleted?
- **Decision.** The engine asks (`orphanArticle`): delete the article too, or keep it as a generic article whose title and aliases are the entity's name and aliases.
- **Why.** Deleting silently can lose a lot of prose; keeping silently leaves stray articles. Kept, the article also keeps the links that point to it working.
- **Related.** Deleting a generic article that is a participant asks too (`removeParticipant`), and the home article can't be deleted.

### Structured panels and the cursor

*Dec 7, 2026 · [wiki](./design/wiki.md#structured-panels)*

- **Question.** Do the data panels on article pages follow the shared cursor?
- **Decision.** They show the full history and mark what holds at the reference cursor: age, current relationships, events in progress.
- **Why.** An article is a reference page, so it shouldn't hide the past or the future; the family tree already gives the one-day snapshot. Marks still make the cursor useful in the wiki.

### Body editing

*Dec 7, 2026 · [wiki](./design/wiki.md#editing)*

- **Question.** How are bodies edited, and how does typing fit commands and undo?
- **Decision.** Markdown source with a live preview and `[[` autocomplete; no WYSIWYG in the MVP. Typing is a local gesture. One `article.setBody` is sent after 1 s without typing, on blur, on Ctrl+S and before leaving the page.
- **Why.** Source editing keeps the stored Markdown exactly what the user wrote. Committing per pause rather than per keystroke keeps project history usable, while the text editor's own undo covers single keystrokes.

### Wiki header and sidebar

*Dec 7, 2026 · [data model](./format/data-model.md#wiki-root-wikijson), [wiki](./design/wiki.md#page-anatomy)*

- **Question.** What are `wiki.json`'s `header` and `sidebar`?
- **Decision.** Ordinary articles whose bodies are shown above and beside every page. `home` stays required, and a new project creates it.
- **Why.** Navigation written as an article needs no extra format or editor, and it uses the same links.

### Article organization

*Dec 7, 2026 · [wiki](./design/wiki.md#out-of-scope-for-the-mvp)*

- **Question.** Do articles get categories, tags or a hierarchy?
- **Decision.** Not in the MVP. Articles are found through links, backlinks, the home page, the sidebar and search.
- **Why.** As with event categories, a registry adds format surface the MVP doesn't need yet.
- **Later.** Article tags could be added as an optional `tags` field, derived into a list as event tags are.

## Engine boundary

### Autosave policy

*Dec 7, 2026 · [engine boundary](./design/engine-boundary.md#autosave)*

- **Question.** Debounced autosave, explicit save, or both? (Previously deferred to the Editing discussion.)
- **Decision.** Both. Flush 1 s after the last change, and at most 10 s after the first unsaved one. Ctrl+S flushes at once. Pending writes also flush when the tab is hidden and before a project closes.
- **Why.** Long-term history comes from git, so saving silently costs nothing, while losing work does. Ctrl+S is kept because users expect it.

### Files changed outside the app

*Dec 7, 2026 · [engine boundary](./design/engine-boundary.md#external-changes)*

- **Question.** What happens when a git checkout, editor or sync tool changes the folder while it is open?
- **Decision.** Detect the change, don't merge. The adapter snapshots `lastModified`, size and folder listings, and compares them on window focus and before every write batch. On a difference it pauses saving and offers to reload (losing session history) or overwrite (writing dirty files only).
- **Why.** A merge across a whole entity graph is a large feature for a rare event. Checking before writes guarantees the app never silently overwrites outside work. `FileSystemObserver` can replace polling later, behind the same flow.

### Subscription dependency tracking

*Dec 7, 2026 · [engine boundary](./design/engine-boundary.md#subscriptions)*

- **Question.** When does re-running every subscription after each commit become too slow?
- **Decision.** Keep re-running every subscription until the 95th-percentile commit-to-last-push time exceeds 50 ms on a fixed benchmark project. The fixture has 10k events, 2k people, 3k relationships, 1k bindings, 200 recurrences and 4 filtered strands. CI measures the time.
- **Why.** The question becomes a measurement with a threshold, instead of a judgment made later. The protocol doesn't change either way.

### Clustering parameters

*Dec 7, 2026 · [engine boundary](./design/engine-boundary.md#catalog)*

- **Question.** Is `resolution` enough control over clustering?
- **Decision.** No. `timeline.window` also takes `minClusterSize` (default 2) and, per strand, `expanded` day ranges. Clusters are identified by the span of days they cover.
- **Why.** `resolution` alone means a cluster can only be expanded by zooming in, while the spec also wants expanding on click. Identifying clusters by day span keeps the query stateless: the UI holds the expanded spans as presentation state.

### Detecting the same folder twice

*Dec 7, 2026 · [engine boundary](./design/engine-boundary.md#detecting-the-same-folder)*

- **Question.** `isSameEntry` compares handles, but a folder can be reached through several handles, or from another tab.
- **Decision.** Compare against every open project with `isSameEntry`, across tabs through a `BroadcastChannel`, under a Web Locks API lock. Nested folders are found with `resolve()` and allowed, except inside a typed folder. Symlink aliases are an accepted residual risk.
- **Why.** The closed format rules out a lock file. External-change detection catches the remaining case before any data is overwritten.

### Very large projects

*Dec 7, 2026 · [engine boundary](./design/engine-boundary.md#opening-a-project)*

- **Question.** Should `project.open` stream files rather than send them in one message?
- **Decision.** Yes. Opening is `project.open.begin`, then `project.open.files` chunks of about 8 MB, then `project.open.end`. Files cross as `{ path, bytes }` with transferred `Uint8Array`s, in both directions, and the engine decodes them itself.
- **Why.** One message would hold the whole project as strings on both threads at once. Transferred bytes are never copied. Decoding in the engine with a fatal decoder is also the only way it can enforce the format's UTF-8 and BOM rules.

## Timeline display

### First read-only timeline

*Dec 8, 2026 · [timeline display](./design/timeline-system.md#timeline-display), [engine boundary](./design/engine-boundary.md#catalog)*

- **Question.** Where the spec leaves the read-only timeline open, what does the first implementation do?
- **Decision.**
  - **Participants.** A birth's or death's `subject` counts as a participant for filters, as relationship participants do for the events that bound them.
  - **What clusters.** Only point-like items cluster: both ends are real days and the item spans fewer than `resolution` days. Longer spans and indeterminate items are never clustered.
  - **Expanded ranges.** An item belongs to an expanded range if it intersects it, and a chain of nearby markers breaks across one.
  - **Header counts.** A strand header counts the matching events of the whole timeline, not only the window, so it stays still while scrolling.
  - **Saved filters.** A missing saved filter matches nothing, like one caught in a loop. Categories and tags match exactly.
  - **Invalid events.** An event whose start is after its end is drawn from its earliest to its latest day; the warning belongs to the checks.
  - **Displayed calendar.** It is UI state, not stored, and defaults to the timeline's first calendar.
  - **Year ticks.** Year ticks align on the displayed year number, and the first year of every era always has a tick.
  - **Recurrences.** `timeline.window` doesn't expand recurrence rules yet, since that needs the time-difference kernel. Materialized instances show as ordinary events.
  - **New queries.** `timeline.info` gives the UI the strands from `view.json` with readable labels, each calendar's nominal lengths and compile key, the cursors and the events' extent.
- **Why.** Each choice keeps the query stateless and the display stable, and none of them changes the format.

### First timeline editing

*Dec 8, 2026 · [timeline display](./design/timeline-system.md#timeline-display), [calendars](./format/calendars.md#editing-a-calendar), [engine boundary](./design/engine-boundary.md#intent-not-patches)*

- **Question.** How does editing enter the app, and what do the first calendar and event editors cover?
- **Decision.**
  - **Editing frame.** The shell has an Editor Sidebar on the left listing the active viewport's editors, and the editor chosen opens in a panel on the right, beside the viewport. A View Mode toggle hides both (and the wiki's page actions); it is a UI preference kept in the browser, not project data. The timeline offers Event and Calendars; the wiki offers none yet.
  - **Calendar editor.** Creates, duplicates, edits and deletes calendars with `rules` intercalation, every field included. Mean intercalation, cycles and the timeline span stay read-only for now. The draft is checked live with a new query, `calendar.preview`, and saved with one `calendar.edit`, the user choosing keep labels or keep moments in the save dialog.
  - **New commands.** `calendar.create` (a simple default, or a copy of another calendar with fresh month ids, added last to the timeline), `calendar.delete` (refused for the last calendar and for one a recurrence or binding uses), `event.create`, `event.setName`, `event.setDetails`, beside the planned `calendar.edit`, `event.setStart`, `event.setEnd` and `event.delete`.
  - **Keep labels without the recurrence kernel.** Recurrence starts, ends and override days are mapped like any stored day, but not re-snapped; re-snapping waits for the recurrence kernel.
  - **Deleting an event.** Bounds it gives relationships are cleared, era boundaries naming it are removed (a calendar left with none shows astronomical years), bindings on it are deleted, and its article becomes a generic article under the event's name, after one `clearBounds` confirmation. A materialized recurrence instance can't be deleted yet.
  - **Date entry.** Dates are entered as shown in the timeline's calendar: era, year, month and day, checked by the calendar leaf's `inputDate` (golden vectors under `input`). All four time-point states can be entered; approximate (midpoint ± radius) entry waits for the time-difference kernel. Each field of an existing event commits on its own; a new event is created in one command.
- **Why.** The editing frame leaves the timeline visible while editing, so a calendar or date change shows in place. Limiting the calendar editor to rule-based calendars keeps the first version to what the kernel's keep-labels mapping fully handles.

### App frame

*Dec 8, 2026 · `layout.png`*

- **Question.** How is the app window laid out around the viewports?
- **Decision.**
  - **Top bar.** The app icon, the project name, back and forward (browser history), one search box for the whole project (Ctrl+K; wiki pages for now, results at `#/search/…`) and a View/Edit switch.
  - **Menu bar.** A File menu (save, undo, redo, close project), then one tab per viewport: Wiki, Timeline, and Languages and Maps, shown disabled until they exist.
  - **Workspace.** Three columns: Editors, Display (the active viewport, with its own controls in a slim bar above it) and Open Editor. The Open Editor shows only while an editor is open; its × closes it, and its left edge drags to share the width with the Display (the width is kept in the browser; a double-click resets it). View Mode hides the two editor columns.
  - **Wiki page actions.** Edit, Rename, Aliases, Attach subject, Wiki role and Delete sit in a compact bar under the page's type tag, above the title.
  - **Status bar.** The save state and the undo/redo hint.
  - **Scrolling.** The frame fills the window, and each column scrolls on its own.
- **Why.** Fixed places for navigation, editing and status mean switching viewports moves nothing but the content, and room is already kept for the viewports to come.

### Timeline and astronomical editors

*Dec 8, 2026 · [calendars](./format/calendars.md#astronomical-characteristics), [data model](./format/data-model.md#timeline-root-timelinejson), [astronomy](./design/astronomy.md)*

- **Question.** Where are the timeline's span, its cycles and the length of a day set?
- **Decision.**
  - **Editors.** The timeline lists Astronomical, Timeline, Calendars and Event, in that order. Astronomical sets the day length and the cycles; Timeline sets the span. This lifts the read-only span and cycles of [First timeline editing](#first-timeline-editing).
  - **Day length.** The timeline gains an optional `dayLengthMs`, the length of a day in physical time, 24 hours when absent. It is informational: the day stays the unit of all arithmetic. It lets the astronomical view relate bodies to the timeline. Format 0.0.5 adds it, and still reads 0.0.4 files, which are valid 0.0.5 files.
  - **New commands.** `timeline.setSpan` (asks `shrinkRange` when dates fall outside, and clamps the cursors), `timeline.setDayLength`, `timeline.createCycle`, `timeline.editCycle` and `timeline.deleteCycle` (refused while a calendar follows the cycle). A cycle's kind can't change.
  - **Cycle edits.** Aligned mean calendars following the cycle are re-snapped forward onto it. Keep labels keeps the dates of the first mean calendar following it, in the timeline's order.
  - **Entry.** The span and cycle epochs are entered as dates in the shown calendar, within its range. Lengths are exact decimals of a day, up to 9 digits; the day length is in hours.
  - **Astronomy viewport.** Specified, not built: bodies store what the user gives, derived values are display-only, and a computed length reaches the timeline only when the user applies it. Built since: see [Bodies and systems](#bodies-and-systems).
- **Why.** Each value already had a place in the format but no way to set it except by hand. Keeping physical bodies out of calendar arithmetic keeps calendars exact while still letting a world's sky drive them.

## Astronomy

### Bodies and systems

*Dec 8, 2026 · [astronomy](./design/astronomy.md), [data model](./format/data-model.md#body), [specification](./format/specification.md#quantities), [checks](./format/checks.md#bodycycle)*

- **Question.** How are a world's sky and its solar system stored, and what does the Astronomy tab edit?
- **Decision.** One entity type, `body`, in `bodies/`. The format moves to 0.0.6, and still reads 0.0.4 and 0.0.5 files, which are valid 0.0.6 files.
  - **The system is a body.** `kind: "system"` is the root of each tree: a barycenter with no mass of its own, whose mass is the total of its bodies. Dominant bodies sit at its center (no orbit) or orbit it; small satellites need no mass. Several systems are allowed; the tab shows one at a time.
  - **Children are derived** from `parent`, never stored, so they can't drift.
  - **The user picks per pair.** Each pair of equivalent values stores only the one given: semi-major axis or period, eccentricity or orbital angular momentum, rotation period or spin angular momentum. The other is derived.
  - **Quantities** are `{ m, e, unit }`: an integer mantissa, a power of ten and a unit, exact and read back as typed. The unit factors are part of the format.
  - **The timeline** gains `home`, the home world, and each cycle an optional `body`. Both are informational.
  - **New rule:** `body.cycle` (undismissable). Physical warnings (Hill radius, Roche limit, crossing orbits, mismatched cycles) are shown, never stored.
  - **New commands:** `body.create`, `body.edit`, `body.setParent`, `body.delete` (asks the new `deleteSubtree`) and `timeline.setHome`; new queries `astronomy.info`, `astronomy.positions` and `astronomy.distance`.
- **Why.** A system that is itself a body leaves room for binary stars and for several systems without another entity type. Storing only what was given, in the user's own form, keeps the files exact and diffable while letting the physics improve without migrations.
- **Still open.** Mutual orbits around a barycenter, a shared cursor command, generated sky events, fixed skies and precession, under [Open questions](./design/astronomy.md#open-questions).

### Calendars follow bodies

*Dec 9, 2026 · [calendars](./format/calendars.md#astronomical-characteristics), [astronomy](./design/astronomy.md#tie-to-the-timeline), [data model](./format/data-model.md#timeline-root-timelinejson)*

- **Question.** Should the timeline keep its own copy of the year, the month and the day, or take them from the bodies?
- **Decision.** From the bodies. The format moves to 0.0.7 and reads no earlier file.
  - **Calendars name bodies.** The timeline's `cycles` and a calendar's `solarCycle` and `lunarCycle` are gone. A calendar names `body`, a body orbiting a star, whose orbital period is its year, and `satellite`, a body orbiting it, whose synodic period is its month. It names at least one: solar calendars a body, lunar ones a satellite, lunisolar ones both. Rules calendars name them too, for drift.
  - **The day is the home world's.** `dayLengthMs` is gone. A day lasts the home world's mean solar day, or 24 hours without one. A home world whose day depends on local days gets a warning and 24-hour days.
  - **Exact cycles.** A cycle's length and reference instant are rounded to billionths of a day before the calendar kernel sees them. The instants come from mean longitudes: 0 for the year (the March equinox when the reference direction is the equinox), mean conjunction for the month (the new moon).
  - **Edits that move calendars.** `body.create`, `body.edit`, `body.setParent`, `body.delete` and `timeline.setHome` take an optional `mode`. When they change the year or month of a mean calendar, they are calendar edits, rejected with `needsMode` until a mode is given, and behave as the old cycle edits did. A body a calendar follows can't be deleted.
  - **Removed.** The Astronomical editor, `timeline.setDayLength`, `timeline.createCycle`, `timeline.editCycle` and `timeline.deleteCycle`, and the `cycleMismatch` and `dayMismatch` warnings. The Calendars editor picks the bodies.
  - **New projects** hold the Sun, Earth (the home world) and the Moon, given so that the Gregorian calendar's cycles come out exactly as before.
- **Why.** Two copies of the same numbers drift apart, and the links and "Use it" buttons only existed to bring them back together. Rounding to an exact decimal at the boundary keeps the calendar arithmetic exact, which was the reason for the copies.
- **Supersedes** the cycles and day length of [Timeline and astronomical editors](#timeline-and-astronomical-editors) and the informational links of [Bodies and systems](#bodies-and-systems).

### Astronomy module spec

*Dec 10, 2026 · [Astronomy module spec](./Astronomy%20module%20spec.md), [astronomy](./design/astronomy.md#spec-gaps), [data model](./format/data-model.md#body), [specification](./format/specification.md#versioning), [checks](./format/checks.md#bodycycle)*

- **Question.** How does Lorebat adopt the Astronomy module spec, which models bodies by class and solves groups of values from any valid set of inputs?
- **Decision.** Literally. The format moves to 0.0.8 and reads no earlier file.
  - **No system node.** Each system is a tree around one central body, whose `parent` is null and which holds the system's `age`. The project's systems are its central bodies.
  - **Classes.** A body's `kind` becomes a `class` (star, remnant, giant, terrestrial, minor, belt) and `subtype`, which decide which fields it may have.
  - **Pinned, default, derived.** Values are stored in groups (bulk, orbit, spin, climate). The user's pins are kept in edit order; template values are defaults. When a group is over-determined, a default gives way first, then the oldest pin.
  - **Never block, just show.** Physical checks come in three tiers, error, warning and hint, and are shown, never stored, and never refuse a save. Handwave and artificial bodies show errors only.
  - **Field help.** Every field name opens a card with its description, provenance, formula (LaTeX rendered to MathML with Temml) and a source.
  - **New command:** `body.convert`, a star to a remnant or a body to a ring, offered by the checks that call for it.
  - **Gaps** where the spec and the editor didn't meet are resolved in [Spec gaps](./design/astronomy.md#spec-gaps): orientation fields kept, synodic periods derived, moons measured against their planet's year and equator, circumbinary planets dropped until binary barycenters, pins in edit order, `spin.slowBranch`, L/T/Y spectral types.
- **Why.** One source for the physics, shared with whoever wrote the spec, and a solving model that lets a worldbuilder start from whichever values they know.
- **Supersedes** the system node, the "given, not derived" rule and the per-pair choice of [Bodies and systems](#bodies-and-systems).

### Instants in SI seconds

*Dec 10, 2026 · [calendars](./format/calendars.md#timeline-and-calendars), [data model](./format/data-model.md#timepoint), [specification](./format/specification.md#versioning), [astronomy](./design/astronomy.md#tie-to-the-timeline)*

- **Question.** Stored moments were day numbers, and a day lasted the home world's solar day, so the timeline and astronomy carried a hidden canonical world, and a calendar of another world couldn't count its own days. What should a moment be?
- **Decision.** An **instant**: a whole number of SI seconds from t = 0. The format moves to 0.0.9 and reads no earlier file.
  - **Everything stored in time is an instant.** A time point's `t`, the timeline's `span` `{ min, max }`, the cursors, a recurrence override's `expected`, a calendar's `epoch` (the start of its local day 0) and a body orbit's `epoch`.
  - **Each calendar counts its own world's days.** Its day is the mean solar day of the body it is kept on (`body`, or the satellite's parent for a lunar calendar), rounded to whole nanoseconds; its cycles are measured in it. The calendar kernel is unchanged: it still works in whole local days, and a clock (`epoch`, `dayNs`) turns them into instants exactly, in integers. A world without a solar day keeps no calendar. A body edit that changes a calendar's day is a calendar edit of it, asking keep labels or keep moments.
  - **No home world.** `timeline.home`, `timeline.setHome`, the `localDay` unit and the `homeDay` warning are gone. Periods are typed and shown in SI units, hours, Earth days of 86 400 s and Julian years.
  - **Display.** `view.json` gains `display`, the calendar each view (timeline, astronomy) shows, or null for the **counter**: time since t = 0 as `t = 1,234 d 04:05:06`, then Julian `yr`, `Myr` and `Gyr`. `view.setDisplay` sets it; deleting a calendar resets views that show it. New projects show the Gregorian calendar in both.
  - **Time of day.** Dates take an optional local `hh:mm`, a local hour being a 24th of the calendar's day; time differences gain `second`, `minute` and `hour` shifts, and a `day` shift without a calendar is 86 400 s.
- **Why SI seconds.** They belong to no world, so every calendar meets the others only as seconds, and they are the unit the orbit kernels already worked in. Whole seconds in a JSON number reach ±2⁵³ s, about ±285 million years, which spans any history a timeline holds, and stay exact. Milliseconds would cut that range to ±285 thousand years for a precision no event needs; nanoseconds as bigints would be exact everywhere but aren't plain JSON numbers and cost every comparison. Deep astronomical time (a star's age) stays a quantity, not an instant. Sub-second precision, where it matters, lives in the clocks: a day is exact to the nanosecond, so day boundaries don't drift.
- **Supersedes** the home world and day of [Calendars follow bodies](#calendars-follow-bodies).
