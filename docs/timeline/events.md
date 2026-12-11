# Events

An event is a span defined by two [time points](../format/time-points.md), start and end. When both are the same, the event collapses to a single point and displays one value.

Every event appears on the timeline unless a filter hides it or its start or end is unknown. Events can be filtered by participants, places, types and tags.

## Attributes

All attributes are user-defined.

- **Name** and **description:** free text.
- **Type** (stored as `category`): a user-defined category.
- **Tags:** flags. Filters combine with AND (&), OR (|) and NOT (\~).

Participants and locations are stored and filtered on, but [can't be edited yet](../requirements/events.md#participants-and-places).

## Validity

- An event's start cannot be future-indeterminate, and its end cannot be past-indeterminate.
- The start's inner start must be on or before the end's inner start.
- The start's inner end must be on or before the end's inner end.
- An exact point's inner start and end are both its value.

The event editor points out an invalid event but allows it; it will also be an [undismissable warning](../requirements/checks.md#eventinvalid) once checks are built.

An exact instant outside the timeline's span can't be entered.

The point a move binding is anchored to can't be changed yet, because [moving bound events](../requirements/bindings.md#modes) isn't built.

## Deleting

After one confirmation (`clearBounds`), deleting an event clears the relationship bounds that name it, removes the named eras it begins and the bindings on it, and keeps its article as a generic one. A materialized recurrence instance can't be deleted yet.
