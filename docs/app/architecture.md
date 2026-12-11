# Architecture

## Overview

Where the engine ends and the display begins: what each side owns and what crosses between them.

- **The engine runs in a Web Worker.** The UI talks to it only through asynchronous messages of plain data.
- **The engine is thick.** It owns the project in memory, every change to it, undo and redo, cascades, warnings, derived indexes and the queries that feed each viewport.
- **The UI is thin.** It owns presentation state (zoom, scroll, selection, hover, open dialogs, gestures in progress) and nothing that is saved in the project, except through the engine.
- **Framework-agnostic.** The boundary is a message protocol, so any UI framework can sit on top of it.
- **One engine per project.** The editor can have many projects open at once, and each gets its own engine, storage adapter and client. Nothing done in one project reaches another.

## Layers

Dependencies point one way, from the UI down to the engine. No layer reaches into one above it.

| Layer | Runs on | Owns | Never touches |
| --- | --- | --- | --- |
| Engine | Worker | Project model, commands, history, derived indexes, queries and serialization | The DOM, file handles |
| Storage adapter | Main thread | The project's directory handle, permission prompts, reading and writing files | What the files mean |
| Client | Main thread | A typed, async proxy for the engine: request ids, subscriptions, dropping stale results | Model logic |
| UI | Main thread | Presentation state and rendering | Project data, except through the client |

The engine, storage adapter and client are created once **per open project**; only the UI and the app shell around it exist once. See [Multiple projects](#multiple-projects).

Two further pieces are shared:

- **Protocol:** the types of every message, command, query and result. Types only, no code.
- **Pure leaf modules:** stateless functions the UI may import directly for latency-sensitive work: calendar conversion and formatting, time-point comparison, and time-difference display. They are the same code the engine uses, take everything they need as arguments, and never hold project state.

## Gestures stay local

A message round trip per pointer move would make dragging feel slow, so gestures run on the UI side and commit once. Typing in an article is one: the UI keeps the body and sends one `article.setBody` when the user pauses ([commits](../wiki/editor.md#commits)).

## Multiple projects

A project is not a singleton of the editor. Each gets its own engine worker, storage adapter and client, with its own revision counter, history, subscriptions, dirty set and derived indexes. The app opens [one at a time](../requirements/projects.md) so far.

- **No shared state.** The engine has no module-level mutable state; everything hangs off the project it opened. Pure leaf modules and kernels are stateless, so sharing their code is safe. Compiled calendars and other caches belong to one project's engine.
- **No cross-project references.** UUIDs are unique only within a project. Two projects may hold the same UUIDs (one folder copied from the other) without conflict, since no lookup ever crosses a project.
- **App-level data stays out of projects.** The app shell keeps the last folder's handle in IndexedDB. It never writes it into a project folder, and no engine reads it. A project's own settings and view state live in its `settings.json` and `view.json`.

## Module layout

Packages are in `packages/`:

- `protocol`: message, command, query and result types.
- `engine`: the engine, run in a Web Worker (`src/worker.ts`, `src/engine.ts`).
  - `io/`: decoding, strict JSON, layout, schema validation, versions and canonical form.
  - `model/`: the project in memory, with history and derived indexes.
  - `kernels/`: pure numeric code, one folder per kernel.
  - `wiki/`, `timeline/`, `bodies/`: commands (and the wiki's queries); `queries/`: the other queries.
  - `links/`: the entity-link grammar, a pure leaf module the UI imports too.
- `client`: the typed proxy for one engine.
- `storage-fsa`: the File System Access adapter, for picked folders and projects kept in the browser.
- `ui`: the app shell and viewports (vanilla TypeScript, CodeMirror for the editor, markdown-it for rendering).

`schemas/` is bundled into the engine by `scripts/bundle-schemas.mjs`.

Import rules are enforced by TypeScript project references and `eslint.config.js`:

- `engine` imports only `protocol`.
- `client` and `storage-fsa` import only `protocol`.
- `ui` imports `client`, `protocol` and the engine's pure leaf modules and kernels, never the rest of `engine`.
