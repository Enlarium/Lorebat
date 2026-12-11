# Time points

What a time point means. Its stored shape is [TimePoint](./data-model/time.md#timepoint).

## States

Every time point has one of four stored states. Approximate is not a separate state: it is another way of entering a bounded point ([not built yet](../requirements/events.md#approximate-entry)).

| State | Stored value | Meaning | Can be bound |
| --- | --- | --- | --- |
| Exact | One instant | A single moment | Yes |
| Indeterminate | `past` or `future` | Outside the timeline's span in that direction (eternal or out of scope) | Yes |
| Bounded | Start and end points, each exact or indeterminate | Somewhere within the span, inclusive | Yes, by start, middle or end |
| Unknown | Nothing | A placeholder to be replaced | No |

## Bounded points

- **Inner points.** A bounded point has three: start, middle and end. The middle is (start + end) / 2, rounded down. A bounded point with an indeterminate endpoint has no middle.
- **Endpoints** may be exact or indeterminate. (Approximate is itself a form of bounded, so it cannot be an endpoint.) A future-indeterminate start or a past-indeterminate end is invalid.
- **Exact points as bounded.** For comparisons, an exact point's start, middle and end are all its value.

## Ordering and comparisons

Indeterminate values sort outside the range: past before every instant, future after every instant. A comparison between points whose possible spans overlap gives **maybe**. A maybe raises no warning unless a binding is involved. The exact rules are in [Checks](../requirements/checks.md#three-valued-comparison).
