# Performance

## Subscription budget

Every live subscription is re-run after each commit. Tracking which entities each query read, and re-running only those it touched, can come later behind the same protocol.

- **Trigger:** add dependency tracking when the 95th-percentile time from a commit to its last push exceeds **50 ms** on the benchmark project.
- **Benchmark project:** a generated fixture with 10,000 events, 2,000 people, 3,000 relationships, 1,000 bindings in chains up to the default chain limit, 200 recurrences, and 4 strands with filters open over a window of a few hundred years. It lives with the engine's tests, and CI records the timing on every change to the engine. Neither the fixture nor CI exists.

## Search index

A plain folded-text scan is the starting point; an inverted index can come later behind the same query, measured the same way.

## WASM kernels

Kernels are TypeScript. Any can move to WASM where it pays, behind the [kernel conventions](../app/kernels.md).
