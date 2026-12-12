# Release checklist: 0.1.0, then 1.0.0

0.1.0 is a tagged preview of what works. 1.0.0 is the [MVP](./mvp.md) plus Astronomy.

Drafted on December 11, 2026 from the working tree, including uncommitted changes, by reading code and docs. No tests, build or app were run, so line numbers may drift and the bugs listed haven't been reproduced.

## Where we stand

| Area | State |
|---|---|
| File format, loading, saving | Mostly done |
| Wiki | Usable draft |
| Calendars | Strong; mean-intercalation calendars can't be edited |
| Astronomy | Most complete area |
| Timeline | Partial: view, zoom, general events |
| People, places, relationships, bindings, recurrences, filters | Schemas and loading only; the app can't create them |
| Checks and warnings | Missing |
| Family tree | Designed; no code |
| Release basics (CI, version, notices) | Missing |

## 0.1.0: tag what works, safely

### Decisions
- [x] **License:** Apache 2.0 for code, schemas and docs ([decision](../decisions/format.md#license)).
- [x] **Hosting:** the Worker is served at `lorebat.enlarium.com`, set as a custom domain in `wrangler.jsonc`.
- [x] **Version policy:** the app version (0.1.0) is separate from the format version ([decision](../decisions/format.md#app-version-and-format-version)).
- [x] **Compatibility promise:** none for 0.1.0 ([decision](../decisions/format.md#no-compatibility-promise-in-010)). Say so in the release notes.
- [x] **Unfinished UI:** the Maps and Languages tabs are hidden until there is something behind them.
- [x] **Remote images:** accepted; they load without a referrer ([decision](../decisions/wiki.md#remote-images-load)).

### Data safety (blockers)
- [x] Close project asks before dropping edits that couldn't be saved.
- [x] New project refuses a folder with any of the five root files.
- [x] A thrown command no longer stops the article editor committing.
- [x] Thrown errors and worker crashes are shown.
- [x] A folder open in one tab is refused in another ([storage](../app/storage.md#one-tab-per-folder)).
- [x] Tests for `storage-fsa` and `client`.
- [x] A failed first write of a file no longer leaves it empty, which paused saving and made the project unopenable.
- [x] A focus check during a save no longer mistakes Lorebat's own writes for outside changes.
- [x] Closing the browser tab asks first while the editor has uncommitted text.
- [x] Text that can't be committed when its editor closes is offered for copying.

### Other bugs
- [x] The event panel no longer promises a warning that is never created.
- [x] Event commands refuse exact instants outside the timeline span.
- [x] The anchor point of a move binding can't be edited, so dependents aren't left stale. Cascading is part of time logic (1.0.0).
- [x] View Mode closes the article editor, and shows timeline event details read-only.
- [x] The `jupiterRadius` unit is 71,492 km, as the format says; giant-planet formulas keep the mean radius.
- [x] Projects that are too old are no longer told they need a newer Lorebat.
- [x] Opening the Distance calculator no longer throws.

### Release basics
- [x] Commit the current work (live values, wiki date picker, format 0.0.10, astronomy changes, this documentation reorganization), including the untracked files.
- [x] `!` rules in `.gitignore` for `CHANGELOG.md`, workflows, favicon and manifest.
- [x] `CHANGELOG.md`.
- [ ] Date the changelog entry and tag `v0.1.0`.
- [x] CI running `npm run check` and `npm run build`.
- [x] Deploy only after checks pass: set the Workers Builds build command to `npm run check && npm run build` (Cloudflare dashboard).
- [x] Third-party notices in the bundle (`third-party-notices.txt`, linked from the app).
- [x] Security headers (CSP, nosniff, frame-ancestors, referrer policy) in `packages/ui/public/_headers`.
- [x] Version shown in the app; favicon.
- [x] README: current status, live URL, Chromium requirement, "keep projects in git" advice.

## 1.0.0: MVP plus Astronomy

### Decisions (before building the related feature)
- [x] **Family tree design spec:** layout, how "maybe" relationships draw, `familyTree.at` shape ([decision](../decisions/family-tree.md#family-tree-design)).
- [ ] **Editing discussion** for people, places, relationships, bindings, recurrences, filters (listed as not yet held).
- [ ] **Timeline display:** finish strands, filters, quick strands, snapping.
- [ ] **Bodies as article subjects:** the data model allows it; wiki spec and README don't.
- [ ] **Deleting an article** that leaves a relationship with under two participants.
- [ ] **Deleting an event with an article:** ask (spec) or turn generic silently (code, which also drops aliases).
- [ ] **Blocks:** do any warnings become blocks at or after 1.0.0?
- [ ] **Per-project warning levels** and the chain limit default (code: 32).
- [ ] **Leap months placed by the sky:** recommended to defer.
- [ ] **Astronomy deferrals** (binaries, precession, sky events, star map, seasons): recommended all post-1.0.
- [ ] **Several projects at once:** a README goal, one at a time today. Keep or defer.
- [ ] **Schema `$id` base URL.**

### Features, in dependency order
1. [ ] **Entities:** create, edit, delete for people, places (with hierarchy), organizations, states, languages; births, deaths, event participants and places; `orphanArticle`.
2. [ ] **Relationships:** kinds, bounding events, yes/no/maybe.
3. [ ] **Checks:** everything in [checks](./checks.md), run on load and commit; warnings list, dismissal, unknowns list; reference and link validation.
4. [ ] **Time logic:** bindings (cascade, cycles, chain limit), recurrences (expansion, overrides, detach, re-snap), time differences, approximate entry, mean-intercalation editing.
5. [ ] **Timeline UI:** strand and filter editing, saved and global filters, movable current and inspection cursors, snapping, strand lock, relative dates, dragging.
6. [ ] **Wiki:** calendar dates and cursor marks in panels, links into timeline and tree, lifetimes in search.
7. [ ] **Family tree viewport.**
8. [ ] **Settings UI** and nested-folder detection.

### Format freeze and quality
- [ ] Migration framework, tested from the last 0.0.x (or say plainly that pre-1.0 projects won't open).
- [ ] Publish immutable versioned schemas under the `$id` base.
- [ ] 50 ms p95 benchmark in CI.
- [ ] Keyboard access for timeline events and orrery dots; menu arrow keys; announce save state and conflicts.
- [ ] UI tests for the viewports and editor.
