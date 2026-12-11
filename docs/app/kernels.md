# Engine internals

Inside the worker, the engine is split into a TypeScript host and kernels, so that kernels can move to WASM one at a time. All are TypeScript so far.

| Part | Contents |
| --- | --- |
| Host | The entity store, JSON parsing and serialization, commands, history, query assembly |
| Kernels | Calendar tables and conversion, instants and the counter, time-point comparison, interval packing and clustering, [orbits](../astronomy/solving.md) |

## Kernel conventions

The orbits kernel is an exception to the first and third rules: it works on records keyed by uuid, in double precision, for display only.

- **Numbers in, numbers out.** Kernel inputs and outputs are numbers and typed arrays only. No strings, and no JS objects built inside hot loops. A kernel reports failure with a status code, not an exception.
- **Calendar days are 32-bit integers.** Indeterminate values are sentinels: past is −2³¹ and future is 2³¹−1, so they sort outside every real day with a plain comparison. Validation rejects a timeline span, or a calendar range, whose days would not fit between them.
- **Time points pack as `(kind, lo, hi)`.** Kind is exact, indeterminate, bounded or unknown. Exact sets lo and hi to its day; indeterminate to its sentinel; bounded to its endpoints. Unknown is never passed to a kernel that orders points.
- **Entities are handles.** On load the host gives every entity a dense 32-bit handle and keeps the UUID mapping. Kernels see only handles; UUIDs never cross into them.
- **Compiled forms.** A calendar compiles to typed arrays: for every year with a day in the timeline span or the calendar's range, plus the year after, the day it starts on and its `monthsBefore`, and month lengths per year ([conversion](../format/calendars/dates.md#day-and-date-conversion)). Mean intercalation is computed in exact 64-bit integers, never in floating point. A TimeDifference (not built) compiles to an `Int32Array` of opcodes and operands. Both are rebuilt when their source changes.
- **Synchronous and worker-only.** Kernels are plain synchronous calls from the host. WASM modules are only ever loaded inside the worker. The pure leaf modules the UI imports use the TypeScript versions.

## Conformance

A kernel that may move to WASM has a golden-vector suite (so far the calendar kernel, in `packages/engine/test/golden/`): JSON files of inputs and expected outputs. The TypeScript reference and any WASM version must both pass it, so a kernel can be swapped for WASM, or back, without changing its interface or the host.
