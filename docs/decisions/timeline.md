# Decisions: timeline

## First read-only timeline

*Dec 8, 2026 · [timeline display](../timeline/view.md), [engine boundary](../app/queries.md#catalog)*

- **Question.** Where the spec leaves the read-only timeline open, what does the first implementation do?
- **Decision.**
  - **Participants.** A birth's or death's `subject` counts as a participant for filters, as relationship participants do for the events that bound them.
  - **What clusters.** Only point-like items cluster: both ends are real days and the item spans fewer than `resolution` days. Longer spans and indeterminate items are never clustered.
  - **Expanded ranges.** An item belongs to an expanded range if it intersects it, and a chain of nearby markers breaks across one.
  - **Header counts.** A strand header counts the matching events of the whole timeline, not only the window, so it stays still while scrolling.
  - **Saved filters.** A missing saved filter matches nothing, like one caught in a loop. Categories and tags match exactly.
  - **Invalid events.** An event whose start is after its end is drawn from its earliest to its latest day; the warning belongs to the checks.
  - **Year ticks.** Year ticks align on the displayed year number, and the first year of every era always has a tick.
  - **Recurrences.** `timeline.window` doesn't expand recurrence rules yet, since that needs the time-difference kernel. Materialized instances show as ordinary events.
  - **New queries.** `timeline.info` gives the UI the strands from `view.json` with readable labels, each calendar's nominal lengths and compile key, the cursors and the events' extent.
- **Why.** Each choice keeps the query stateless and the display stable, and none of them changes the format.

## First timeline editing

*Dec 8, 2026 · [timeline display](../timeline/view.md), [calendars](../format/calendars/editing.md), [engine boundary](../app/commands.md#intent-not-patches)*

- **Question.** How does editing enter the app, and what do the first calendar and event editors cover?
- **Decision.**
  - **Editing frame.** The shell has an Editor Sidebar on the left listing the active viewport's editors, and the editor chosen opens in a panel on the right, beside the viewport. A View Mode toggle hides both (and the wiki's page actions); it is a UI preference kept in the browser, not project data. The timeline offers Event and Calendars; the wiki offers none yet.
  - **Calendar editor.** Creates, duplicates, edits and deletes calendars with `rules` intercalation, every field included. Mean intercalation stays read-only for now. The draft is checked live with a new query, `calendar.preview`, and saved with one `calendar.edit`, the user choosing keep labels or keep moments in the save dialog.
  - **New commands.** `calendar.create` (a simple default, or a copy of another calendar with fresh month ids, added last to the timeline), `calendar.delete` (refused for the last calendar and for one a recurrence or binding uses), `event.create`, `event.setName`, `event.setDetails`, beside the planned `calendar.edit`, `event.setStart`, `event.setEnd` and `event.delete`.
  - **Keep labels without the recurrence kernel.** Recurrence starts, ends and override days are mapped like any stored day, but not re-snapped; re-snapping waits for the recurrence kernel.
  - **Deleting an event.** Bounds it gives relationships are cleared, era boundaries naming it are removed (a calendar left with none shows astronomical years), bindings on it are deleted, and its article becomes a generic article under the event's name, after one `clearBounds` confirmation. A materialized recurrence instance can't be deleted yet.
  - **Date entry.** Dates are entered as shown in the timeline's calendar: era, year, month and day, checked by the calendar leaf's `inputDate` (golden vectors under `input`). All four time-point states can be entered; approximate (midpoint ± radius) entry waits for the time-difference kernel. Each field of an existing event commits on its own; a new event is created in one command.
- **Why.** The editing frame leaves the timeline visible while editing, so a calendar or date change shows in place. Limiting the calendar editor to rule-based calendars keeps the first version to what the kernel's keep-labels mapping fully handles.

## App frame

*Dec 8, 2026 · `layout.png`*

- **Question.** How is the app window laid out around the viewports?
- **Decision.** A top bar, a menu bar with one tab per viewport, three columns (entries, display, open entry) and a status bar, as described in [window frame](../app/shell.md).
- **Why.** Fixed places for navigation, editing and status mean switching viewports moves nothing but the content, and room is already kept for the viewports to come.
