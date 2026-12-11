# Calendar editor

Creates, duplicates, edits and deletes calendars with `rules` intercalation, every field included. `mean` calendars are shown but [can't be edited](../requirements/calendar-editing.md).

- The body and satellite are picked here, with the day they give.
- The draft is checked live (`calendar.preview`) and saved with one `calendar.edit`, the user choosing keep labels or keep moments in the save dialog ([editing a calendar](../format/calendars/editing.md)).
- A new calendar starts from a simple default or a copy of another, with fresh month ids, and is added last to the timeline.
- The last calendar, and one a recurrence or binding uses, can't be deleted.
