# Editing a calendar

A calendar edit is one `calendar.edit` command and one undo step. The user chooses keep moments or keep labels as part of the edit. Changing a calendar's `epoch`, `epochYear`, `kind`, `intercalation`, `align`, `phaseNano`, `body` or `satellite` is an edit too, and so is a change to the bodies that changes a calendar's day, for that calendar, or the length or epoch of a cycle, once for each calendar that follows it in mean intercalation. Such a change is still one command (`body.create`, `body.edit`, `body.setParent` or `body.delete`), which takes the same mode: keep labels keeps the dates of the first such calendar in the timeline's `calendars` order, and the other calendars are mapped as below. Without a mode the engine refuses it with `needsMode`, so the client can ask. A body a calendar follows or is kept on can't be deleted, and a change that leaves a calendar without its year, month or day is refused.

**Keep moments.** No stored instant changes, so some show new dates. Bindings and recurrences re-evaluate under the new calendar. That can raise `binding.rangeViolated`, `binding.invalidated` or `recurrence.overrideOrphaned`.

**Keep labels.** Every stored exact instant is mapped so that it shows the same date in the edited calendar as before, at the same local time of day:

1. Convert the instant's local day under the old calendar to a date (*y*, *m*, *d*) under the old calendar, using extended year starts if it lies outside the old range.
2. Convert the date back under the new calendar, and take the same share of the new local day. Months are matched by id, so renaming, inserting or reordering months keeps every date in its month. A day past the month's new length falls back to its last day. A month whose id no longer exists, or a month with no days, falls back to the last real day before it in that year; for a deleted month, that is the end of the nearest earlier month of the old order that still exists.

The mapping is order-preserving, so it never makes a valid event invalid. It applies to:

- exact time points and exact endpoints of bounded points, in events and in recurrence `end` points and `edited` patches;
- recurrence `start` and override `expected`, so overrides stay attached (Lorebat maps them but [doesn't re-snap](../../requirements/recurrences.md#expansion) yet);
- the cursors in `view.json`;
- the `epoch` of every other calendar, so the other calendars stay aligned with the moments they label. An other calendar with `mean` intercalation and `align: cycles` is not mapped: its `epoch` is re-snapped forward from the mapped instant, since it must stay on a cycle instant.

Era boundaries need no mapping: they point at events, whose instants are mapped.

**Range shrink.** If, after the edit, exact instants fall outside the timeline span, the engine returns `needsConfirmation` with kind `shrinkRange`, listing the entities affected. A change to the timeline span itself is handled the same way. On confirmation:

- each exact instant before the span becomes indeterminate past, and each one after it indeterminate future, including the endpoints of bounded points;
- a bounded point whose two endpoints become the same indeterminate value becomes that indeterminate point;
- the cursors are clamped into the span;
- a recurrence whose `start` falls outside cannot be converted, since its start must be exact, and raises `recurrence.invalid` until the user fixes it.

A calendar's range limits only its own display and input, so shrinking it never needs confirmation.
