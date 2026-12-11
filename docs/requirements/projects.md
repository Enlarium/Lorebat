# Projects: unbuilt features

## Several projects at once

The engine, client and storage adapter are already per project, but the app opens one at a time and remembers only the last folder.

- Projects open side by side, from any locations, with no shared state and no cross-project references.
- The app shell keeps the list of recent projects, their directory handles and the window layout, never in a project folder.
- Closing one flushes its writes and terminates its worker, leaving the others unaffected.

## Detecting the same folder

- **Within a tab,** the app shell compares a new root handle against every open project's handle with `isSameEntry`.
- **Across tabs,** each tab announces its open projects' handles on a `BroadcastChannel` (handles are structured-cloneable). A tab asks the others before opening a folder, and they compare with `isSameEntry` too. The check and the open run under one Web Locks API lock (`lorebat:open`), so two tabs can't race through it.
- **Nested folders.** A folder inside an open project, or one containing it, is found with `resolve()`. It is allowed: readers ignore unknown root folders, so neither project sees the other's files. The one exception is a folder inside an open project's typed folder, which is refused, since it would make that project fatal.
- **Residual risk.** One folder reached through two different paths (a symlink, say) may not compare equal. This is accepted. [External changes](../app/storage.md#external-changes) are the backstop: the second engine's writes show up as outside changes to the first.
- **No lock file.** The format is closed, so no marker can be written into the folder.

The app shell refuses to open a folder that is already open, and focuses the existing one instead, since two engines writing one folder would overwrite each other. The cross-tab check is wanted even while each tab holds one project.

## Reading the folder

The storage adapter reads the root and one folder level only, so a subfolder inside a typed folder, which the format makes fatal, isn't seen.

## Migrations

There is no migration framework: the engine reads only versions that need none. From 1.0.0, every version change comes with a [migration](../format/versioning.md).

## Settings

Settings have no editor or commands. Changes that alter behaviour (`settings.setChainLimit`, `settings.setDefaultDeathState`) enter history.
