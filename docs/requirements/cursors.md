# Cursors

The project has a current-moment cursor and an optional inspection cursor, both instants. Both are saved in the project's view state (`view.json`) and have no effect on warnings, constraints or bindings.

|  | Current day | Inspection cursor |
| --- | --- | --- |
| Exists | Always | Only when created |
| Movable | Only while no inspection cursor exists | Yes |
| Reference for relative display | When no inspection cursor exists | Whenever it exists |
| Greys out the future region | Yes | No |
| Shared across viewports | Yes | Yes |

- **Current day** must always be an exact date.
- **Deleting the inspection cursor** returns relative views to the current day.
- **Snapping** (toggleable): the cursor snaps to exact time points of visible events, including the inner points of bounded points. With snapping off, it slides freely by day. `timeline.window` already returns the snap targets.
- **Date box:** the active cursor's date is shown in a box in a corner, where it can also be typed in.

## Built so far

The current day is set from the wiki toolbar (`view.setCursors`) and drawn on the timeline. The astronomy view starts at it and has its own shown instant.

## Remaining

- Creating, moving and deleting the inspection cursor, and moving either on the timeline.
- Relative display against the cursor ([relative dates](./relative-dates.md)).
- **Dragging** is a local gesture: the UI moves its own copy, formats the date with the pure calendar module, snaps, and sends one command on release.
- **Undo.** Moving a cursor is view state and shouldn't enter history. Today `view.setCursors` and `view.setDisplay` are ordinary undo steps, since history restores whole entities.
- A shared cursor between the timeline and astronomy views.
