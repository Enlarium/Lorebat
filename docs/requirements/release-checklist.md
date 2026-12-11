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
| Family tree | No code or design |
| Release basics (CI, version, notices) | Missing |

## 0.1.0: tag what works, safely

### Decisions
- [x] **License:** Apache 2.0 for code, schemas and docs ([decision](../decisions/format.md#license)).
- [ ] **Hosting:** a domain for the Worker. `wrangler.jsonc` has `workers_dev: false` and no route, so check the dashboard has one.
- [ ] **Version policy:** app version separate from format version (0.0.10). Recommended: yes.
- [ ] **Compatibility promise:** recommended none, stated in the release notes. Only formats 0.0.9 and 0.0.10 open today.
- [ ] **Unfinished UI:** recommended to hide the Maps and Languages tabs.
- [ ] **Remote images** in articles load from any http(s) address, which exposes the reader's IP. Block, ask, or accept.

### Data safety (blockers)
- [ ] Close project drops unsaved edits when saving is paused or a write fails (`storage-fsa/src/index.ts:143`, `:166`).
- [ ] New project overwrites existing `settings.json`, `view.json`, `timeline.json` or `wiki.json`; only `project.json` is checked (`storage-fsa/src/index.ts:90`).
- [ ] One thrown command stops the article editor committing for good (`ui/src/wiki/editor.ts:50`).
- [ ] Surface thrown errors and worker crashes (`ui/src/commands.ts:11`, `client/src/index.ts:31`).
- [ ] Warn or block when two tabs open one folder.
- [ ] Add tests for `storage-fsa` and `client`, which have none.

### Other bugs
- [ ] Event panel promises a warning that is never created (`ui/src/timeline/event-panel.ts:229`).
- [ ] Events can be set outside the timeline span (`engine/src/timeline/commands.ts:239`, `:292`).
- [ ] Editing an event ignores move bindings, leaving dependents stale.
- [ ] View Mode hides "Done" during a wiki edit, and hides timeline event details entirely.
- [ ] Jupiter radius: spec says 71,492 km, code uses 69,911 km (`kernels/orbits/units.ts:34`). Settle before projects store values in it.
- [ ] "Needs a newer Lorebat" also appears for projects that are too old (`ui/src/main.ts:41`).

### Release basics
- [ ] Commit the current work (live values, wiki date picker, format 0.0.10, astronomy changes, this documentation reorganization), including the untracked files.
- [ ] Add `!` rules to `.gitignore` first: it silently ignores `LICENSE`, `CHANGELOG.md`, workflows, favicon and manifest.
- [ ] `version` fields, `CHANGELOG.md`, git tag.
- [ ] CI running `npm run check` and `npm run build`; deploy only after it passes.
- [ ] Third-party notices in the bundle (none today).
- [ ] Security headers (CSP, nosniff, frame-ancestors, referrer policy) in `packages/ui/public/_headers`.
- [ ] Version shown in the app; favicon.
- [ ] README: current status, live URL, Chromium requirement, "keep projects in git" advice.

## 1.0.0: MVP plus Astronomy

### Decisions (before building the related feature)
- [ ] **Family tree design spec:** layout, how "maybe" relationships draw, `familyTree.at` shape.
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
