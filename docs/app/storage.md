# Storage

The engine never sees a file handle. It sees files only as `{ path, bytes }`: a path relative to the project folder and the file's raw contents as a `Uint8Array`, transferred rather than copied. The engine decodes them with `TextDecoder("utf-8", { fatal: true })`, so it can enforce the format's encoding rules (valid UTF-8, no byte-order mark) itself; text decoded on the main thread would already have lost that information.

## Creating a project

The adapter refuses a folder that already has any of the five [root files](../format/project-layout.md#root-entities), and writes nothing to it.

## One tab per folder

Two engines writing one folder would overwrite each other, so a folder opens in one tab only. A tab with a project holds a [Web Lock](https://developer.mozilla.org/docs/Web/API/Web_Locks_API). Before opening a folder, a tab asks the others over a `BroadcastChannel`, which carries the directory handle for `isSameEntry`, and waits for every lock holder to answer. If one doesn't within 3 s, the user decides. The check and the claim run under the lock `lorebat:open`, so two tabs can't both be told a folder is free.

## Projects in the browser

Firefox, Safari and Brave (by default) can't open a folder on the user's computer. There, a project folder lives in the browser's [origin private file system](https://developer.mozilla.org/docs/Web/API/File_System_API/Origin_private_file_system), as `projects/<random id>/`. It gives the same directory handles, so the adapter, autosave and the tab lock work as with a picked folder. Where folders can be opened, the start screen links to this too, since a setting or policy can block the picker without removing it.

- **No registry.** The list of projects is the folders under `projects/`, each named by its own `project.json`.
- **Download** zips every file, including the dot entries and unknown root files the format ignores, under one folder.
- **Import** always makes a new project and never writes over one. `project.json` may be at the zip's top or in its one top folder. A zip that isn't a Lorebat project, or has an unusable path, leaves nothing behind.
- **Durability.** The browser may evict the data. The app asks for persistent storage and tells the user to download regularly.
- **Not supported:** a browser without a private file system (some private windows, blocked site data) or without `createWritable` (older Safari).

## Opening a project

1. The storage adapter asks for the folder and reads `project.json`. If it lacks the [format marker](../format/project-layout.md#identity), the adapter reports "not a Lorebat project" and stops. Nothing is sent to an engine, and nothing is written.
2. The adapter starts a worker, sends `project.open.begin`, and then reads the remaining files and sends them in `project.open.files` messages of about 8 MB each, transferring the buffers. It ends with `project.open.end`, which returns the load summary. Files are only buffered until `project.open.end`; the engine does nothing else while an open is in progress, and any other request gets `notOpen`.
3. The engine parses each file, checks its [version](../format/versioning.md), validates it against `schemas/`, and checks that its folder matches its header `type`.
4. It builds the derived indexes and compiles the calendars.
5. It returns a load summary: the project's name, entity counts and misplaced files. It doesn't [run checks](../requirements/checks.md) yet.

Only the fatal problems listed in the [Project Format specification](../format/validity.md) fail it: unreadable JSON, a missing root entity, a file that fails its schema or is newer than the engine supports, a duplicate uuid, or calendars that can't be computed. The open then returns an `invalidProject` error listing every problem, and the engine stays closed.

A worker accepts one open sequence in its lifetime. `project.close` flushes nothing by itself: the adapter first writes any pending batch, then sends `project.close`, and then terminates the worker.

## Saving

- **Canonical serialization lives in the engine,** since it is pure: header first, then fields in schema order, pretty-printed, encoded to UTF-8.
- Each committed transaction marks the entities it touched as dirty. The engine turns dirty entities into a **write batch**: files to write (`{ path, bytes }`, transferred) and paths to delete.
- The storage adapter writes the batch and reports back which paths succeeded. Failed writes stay dirty.
- The engine pushes a `dirty` notice after each commit that dirties something. The adapter requests a batch whenever its autosave policy says to.

## Autosave

The project is saved automatically. Long-term history comes from git, so silent saving loses nothing the user can't get back.

- **Debounced.** The adapter flushes 1 s after the last `dirty` notice, and never later than 10 s after the first unsaved one, so continuous editing still saves.
- **Explicit.** Ctrl+S (Cmd+S) flushes at once. It is never needed, but it is there for users who expect it.
- **Lifecycle.** Pending writes flush when the tab becomes hidden (`visibilitychange`), and before a project is closed. While changes are unsaved, `beforeunload` asks before leaving.
- **Closing.** If the flush before a close leaves anything unsaved (a failed write, or saving paused), the UI asks before closing. A file whose first write fails is removed, so no empty file is left behind.
- **One batch at a time.** A flush that starts while another is writing waits for it, so writes never interleave.
- **Feedback.** The UI shows a small saved, saving or unsaved indicator, driven by the `dirty` notice and the adapter's write results.

## External changes

Another program may change the folder while it is open: a git checkout or pull, a text editor, a sync tool. The app doesn't merge. It detects the change and lets the user choose.

- **Snapshot.** The adapter records each file's `lastModified` and size when it reads or writes it, and the list of files in each folder.
- **When it checks:** when the window regains focus, and before every write batch. It compares the snapshot with the folder as it is now, never in the middle of a batch.
- **On a difference,** the adapter pauses saving and the UI offers two choices:
  - **Reload:** close the engine and open the folder again. Session history and unsaved changes are lost, and the prompt says so.
  - **Overwrite:** write the session's state over the outside changes. Only dirty files are written, so files changed outside but not edited in the session keep their outside version. The prompt says this may leave the project mixed.
- **Later:** `FileSystemObserver` can replace polling on focus, behind the same flow.
