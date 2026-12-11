# Timeline display: unbuilt features

What the [timeline view](../timeline/view.md) doesn't do yet.

## Strands and filters

- Editing strands: one to four, each with its own filter expression over participants, places, types and tags, using & (AND), | (OR) and \~ (NOT).
- **Saved filters** that can be named and reused.
- Setting the **global filter**, applied to every strand with each strand's own filter on top.
- **Quick strands.** Clicking a person anywhere opens a strand filtered to them. With four strands open, the user chooses which to replace.
- The strand header's count of matching unknown events links to the unknowns list.
- An event created in a strand is pre-filled from its filter, such as a participant.
- A toggle to unlock strands, so they scroll and zoom separately.

## Axis and cursors

- A column of relative dates down the right edge ([relative dates](./relative-dates.md)).
- A date box showing the active cursor's date, where it can also be typed.
- The inspection cursor, movable cursors and snapping ([cursors](./cursors.md)).

## Editing

- Dragging a point, ending in one `event.setStart` or `event.setEnd`.
- Expanding recurrences in the window ([recurrences](./recurrences.md)).
- Keyboard access to events.
