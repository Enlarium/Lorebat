# Decisions: engine and storage

## Autosave policy

*Dec 7, 2026 · [engine boundary](../app/storage.md#autosave)*

- **Question.** Debounced autosave, explicit save, or both? (Previously deferred to the Editing discussion.)
- **Decision.** Both. Flush 1 s after the last change, and at most 10 s after the first unsaved one. Ctrl+S flushes at once. Pending writes also flush when the tab is hidden and before a project closes.
- **Why.** Long-term history comes from git, so saving silently costs nothing, while losing work does. Ctrl+S is kept because users expect it.

## Files changed outside the app

*Dec 7, 2026 · [engine boundary](../app/storage.md#external-changes)*

- **Question.** What happens when a git checkout, editor or sync tool changes the folder while it is open?
- **Decision.** Detect the change, don't merge. The adapter snapshots `lastModified`, size and folder listings, and compares them on window focus and before every write batch. On a difference it pauses saving and offers to reload (losing session history) or overwrite (writing dirty files only).
- **Why.** A merge across a whole entity graph is a large feature for a rare event. Checking before writes guarantees the app never silently overwrites outside work. `FileSystemObserver` can replace polling later, behind the same flow.

## Subscription dependency tracking

*Dec 7, 2026 · [engine boundary](../requirements/performance.md#subscription-budget)*

- **Question.** When does re-running every subscription after each commit become too slow?
- **Decision.** Keep re-running every subscription until the 95th-percentile commit-to-last-push time exceeds 50 ms on a fixed benchmark project. The fixture has 10k events, 2k people, 3k relationships, 1k bindings, 200 recurrences and 4 filtered strands. CI measures the time.
- **Why.** The question becomes a measurement with a threshold, instead of a judgment made later. The protocol doesn't change either way.

## Clustering parameters

*Dec 7, 2026 · [engine boundary](../app/queries.md#catalog)*

- **Question.** Is `resolution` enough control over clustering?
- **Decision.** No. `timeline.window` also takes `minClusterSize` (default 2) and, per strand, `expanded` day ranges. Clusters are identified by the span of days they cover.
- **Why.** `resolution` alone means a cluster can only be expanded by zooming in, while the spec also wants expanding on click. Identifying clusters by day span keeps the query stateless: the UI holds the expanded spans as presentation state.

## Detecting the same folder twice

*Dec 7, 2026 · [engine boundary](../requirements/projects.md#detecting-the-same-folder)*

- **Question.** `isSameEntry` compares handles, but a folder can be reached through several handles, or from another tab.
- **Decision.** Compare against every open project with `isSameEntry`, across tabs through a `BroadcastChannel`, under a Web Locks API lock. Nested folders are found with `resolve()` and allowed, except inside a typed folder. Symlink aliases are an accepted residual risk.
- **Why.** The closed format rules out a lock file. External-change detection catches the remaining case before any data is overwritten.

## Very large projects

*Dec 7, 2026 · [engine boundary](../app/storage.md#opening-a-project)*

- **Question.** Should `project.open` stream files rather than send them in one message?
- **Decision.** Yes. Opening is `project.open.begin`, then `project.open.files` chunks of about 8 MB, then `project.open.end`. Files cross as `{ path, bytes }` with transferred `Uint8Array`s, in both directions, and the engine decodes them itself.
- **Why.** One message would hold the whole project as strings on both threads at once. Transferred bytes are never copied. Decoding in the engine with a fatal decoder is also the only way it can enforce the format's UTF-8 and BOM rules.
