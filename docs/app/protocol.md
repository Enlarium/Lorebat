# Protocol

## Plain data

Every argument and every result is plain data: values that survive both JSON and structured clone, plus typed arrays for bulk numeric results. No classes, functions, `Map`s, `Set`s or `Date`s cross the boundary. UUIDs cross as strings, and instants as integers.

## Messages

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
