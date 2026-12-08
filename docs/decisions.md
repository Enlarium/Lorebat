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
