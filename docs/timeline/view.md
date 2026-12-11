# Timeline view

A panel of one to four strands shown side by side, each a view of the same timeline with its own filter. What isn't built is in [timeline display](../requirements/timeline-display.md).

## Layout

- **Time runs downward:** earlier at the top, later at the bottom. Each strand is a column.
- **Locked.** Strands scroll and zoom together.
- **Display calendar.** The toolbar picks the calendar the timeline shows, or the counter; the choice is saved in `view.json` as `display.timeline`. Moments are entered in the same calendar, with an optional local time, or as counter values. Ticks fall on that calendar's days, months and years, with local hours between days when zoomed in; the counter ticks at round SI steps.
- **Axis.** Dates run down the left edge. Hovering shows the moment under the pointer, and a box shows the moment at the centre.
- **Current moment.** A horizontal line across every strand, with the future greyed out below it. It is moved from the [wiki toolbar](../wiki/live-values.md).
- **Zoom and scroll.** Wheel, drag, Ctrl+wheel, arrow and page keys, + and −, and Home to fit every event.

## Inside a strand

- **Exact points** are markers.
- **Bounded points** are shaded ranges, with a tick at the middle where one exists.
- **Indeterminate points** are arrows at the edge of the range.
- **Overlapping spans** split into sub-columns within the strand.
- **Dense periods** are clustered into a single marker showing the event count, which expands on click or zoom ([how](../app/queries.md#timeline-layout)).

## Strands and filters

- Strands, their order, their filters and the global filter come from `view.json`. Each filter is a [FilterExpr](../format/data-model/world.md#filterexpr), applied on top of the global one.
- **Strand header:** its filter, the number of matching events on the whole timeline, and the number of matching events with unknown times.
- Selecting an event highlights it in every strand that shows it.

## Editors

- **Timeline:** the timeline's span.
- **[Calendars](./calendar-editor.md).**
- **Event:** the selected event, or a new one. Each field of an existing event commits on its own; a new event is created in one command. All four time-point states can be entered.
