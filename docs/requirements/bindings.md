# Bindings

A binding constrains one time point (the dependent) to a range of time differences from another (the anchor). Bindings connect arbitrary pairs of points, including the start and end of the same event, so a one-day event's end can move with its start.

## Point references

A reference names an event, which of its points (start or end), and, for a bounded point, which inner point (start, middle or end):

```json
{ "event": "<UUID>", "point": "start", "part": "mid" }
```

Cursors cannot be referenced, and neither can the middle of a bounded point with an indeterminate endpoint. Unknown points cannot be anchors or dependents; to bind something whose date is unknown, use a bounded point.

## Range

Each binding has a minimum and maximum time difference. Either can be:

- **Zero:** the same day as the anchor.
- **Equal to the other:** a fixed offset.
- **Absent:** unbounded on that side ("at least 3 days after", "no later than a year after").

Bindings follow the same rules as bounded points.

## Modes

- **Warn:** a violation raises a warning.
- **Move:** the dependent moves with the anchor. Allowed only when both points are exact.
- **One moving binding per point.** A point may have any number of warn bindings.
- **Cascades.** Moving an anchor moves its whole chain as one undo step. Points moved by a cascade can break their own warn bindings.

## Cycles

Circular bindings are forbidden. Adding a binding runs a cycle check on the binding graph and is rejected if it would create a cycle. A maximum chain length (`settings.chainLimit`: a default, or one set by benchmark) also caps chains for performance; bindings that exceed it are rejected.

## Invalidation

If a point's state changes so a binding is no longer valid (an anchor becomes unknown, or a move binding's anchor stops being exact), the binding raises an undismissable warning. The dependent keeps its last position until the user resolves it.

## Commands

`binding.add`, and `settings.setChainLimit` for the chain limit. Moving an anchor cascades in one transaction: dragging a wedding moves a feast bound to it and re-checks the warn bindings the feast now breaks, and one undo reverses all of it. Today `event.delete` already deletes the bindings on the event.

## When time differences are built

Move bindings aren't cascaded yet. When [time differences](./time-differences.md) are built:

- Replace the refusal in `anchorProblem` (`packages/engine/src/timeline/commands.ts`) with the cascade, and update its tests (`packages/engine/test/event-edit.test.ts`) and the note in [Events](../timeline/events.md#validity).
- Cascade, too, from the two edits that move instants without going through that check: a calendar edit with keep labels, and a timeline span shrink. Today either can leave a dependent behind.

