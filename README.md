# Lorebat

Lorebat is a local-first worldbuilding editor. It keeps a world's people, places, events, relationships and articles on one chronological timeline per project and checks them for consistency.

It is a personal tool, built first for its author. It has no accounts, onboarding or multi-user features.

## Phase

This project is currently in the early development phase (0.\*.\*) and breaking changes may be implemented aggressively until the first release (1.0.0).

## Goals

- **Self-contained projects.** A project is a folder of JSON files, one per entity, each identified by a UUID. References always use UUIDs, so renaming never breaks links.
- **Many projects, fully isolated.** The editor can open several projects at once, from any locations. Each runs in its own engine and shares nothing with the others, so editing one never affects another. Each project carries its own settings (`settings.json`) and saved view state (`view.json`).
- **Open format.** The on-disk format is strictly defined and closed, so other clients can read and edit the same projects. See the [Project Format specification](./docs/format/specification.md).
- **Consistency over enforcement.** Problems raise warnings, dismissable or undismissable, rather than blocking edits. Every check has its own enforcement level, so it can be tightened into a block later.
- **One shared "now".** A current-day cursor (and an optional inspection cursor) is global to the project and drives every viewport.
- **Git-friendly storage.** Files are pretty-printed with a fixed key order, so diffs stay small and readable. Long-term history comes from keeping the project folder in git; in-app undo and redo cover the current session.

## Platform and architecture

- **Browser app on local folders.** Lorebat runs in the browser and reads and writes project folders directly through the File System Access API. Chromium-based browsers only.
- **TypeScript, WASM-ready.** The engine (calendar, time points, bindings, recurrences, validation) is pure TypeScript with no dependency on the DOM or file system. It runs in a Web Worker and the UI reaches it only through serializable messages, so hot paths can move to WASM where needed. Likely candidates: calendar conversion tables, binding cascades and cycle checks, and recurrence expansion. See the [Engine Boundary design spec](./docs/design/engine-boundary.md).
- **JSON Schema contract.** Every entity file is validated against JSON Schema (draft 2020-12) in [`schemas/`](./schemas/), which together with the format specification, its [checks](./docs/format/checks.md) and [calendar arithmetic](./docs/format/calendars.md) defines the format.

## MVP scope

The MVP has three viewports, all linked through the shared cursors:

- **Timeline:** the full model in the [Timeline System design spec](./docs/design/timeline-system.md). That covers custom solar, lunar and lunisolar calendars with named eras (arithmetic in [Calendars](./docs/format/calendars.md)), time points, events, births and deaths, relationships and the events that bound them, time differences, bindings, recurring events, cursors, warnings and the unknowns list, and the timeline display with its strands and filters.
- **Wiki:** Markdown articles, each optionally linked to one person, place, event or reserved entity, with links to any entity, plus search. See the [Wiki design spec](./docs/design/wiki.md). Generic entities, such as objects and species, are articles with no link. Organizations, states and languages are reserved entity types: they have a name and an article, and can be participants, but have no fields of their own yet.
- **Family tree:** relationships as they stand at the cursor's date, linking to the timeline and wiki.

## After the MVP

- **Conlangs.** The `language` entity type is reserved now, so articles and people can link to languages before the language tools exist.
- Fields for the reserved organization and state types (members, leadership, territory).
- A time-aware place hierarchy, evaluated at the cursor.

## Out of scope

- Narrative order (chapters, flashbacks, reveals).
- Collaboration, sync and hosted storage.
- Browsers without the File System Access API.
- Exporting individual entities.
- A map viewport (far future).

## Development

Requires Node.js 24 or later.

```sh
npm install
npm run check      # type-check, lint and test
npm test           # tests only
npm run dev        # the app, at http://localhost:5173 (Chromium-based browsers)
npm run build      # a static build in packages/ui/dist
npm run preview    # build, then serve it locally as the Cloudflare Worker would
npm run deploy     # build, then deploy to Cloudflare (run `npx wrangler login` first)
```

The app is deployed as a Cloudflare Worker that only serves the static build (`wrangler.jsonc`). Projects stay on the user's machine. With Workers Builds connected to the repository, set the build command to `npm run build` and the deploy command to `npx wrangler deploy`.

- `packages/protocol`: types shared across the engine boundary.
- `packages/engine`: the engine, run in a Web Worker (`src/worker.ts`, `src/engine.ts`). `src/io/` reads and writes project files: decoding, strict JSON, layout, schema validation, versions and canonical form. `src/model/` holds the project in memory, with history and the link index. `src/wiki/` has the wiki's commands, queries, search and structured panels. `src/links/` is the entity-link grammar, a pure leaf module the UI imports too.
- `packages/client`: the typed proxy for one engine: requests, subscriptions, notices.
- `packages/storage-fsa`: the File System Access adapter: opening, autosave, write batches and external-change detection.
- `packages/ui`: the app shell and the wiki viewport (vanilla TypeScript, CodeMirror for the editor, markdown-it for rendering).

The app is a draft that implements only the wiki. See [Wiki draft status](./docs/design/wiki.md#draft-status).
- `schemas/` is bundled into the engine by `scripts/bundle-schemas.mjs` before every type-check and test run.
- Import rules between packages are enforced by `eslint.config.js` and each package's `tsconfig.json`.

## Feedback

The start screen and status bar link to GitHub issue forms for bug reports and feature requests (`.github/ISSUE_TEMPLATE/`). Submitting one needs a GitHub account. New issues are labelled `needs-triage`.

## Design documents

All specifications live in [`docs/`](./docs/README.md), which indexes them with their status and the discussions still to have. Resolved questions are recorded in the [decision log](./docs/decisions.md).
