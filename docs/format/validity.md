# Validity

A project's problems fall into two classes.

## Fatal: the project does not open

A reader MUST refuse to open a project, and SHOULD report every offending file, if any of these hold:

- A root entity is missing, duplicated, or doesn't match its reference in `project.json`.
- An entity file is not valid UTF-8 or not valid JSON, or has duplicate keys.
- An entity file fails its schema, including an unknown `type` or an unknown field.
- A file is newer than the reader supports.
- Two entity files share a uuid.
- A file other than the allowed ones sits inside a typed folder.
- The timeline or its calendars can't be computed:
  - a uuid in timeline `calendars` names no calendar, or a calendar file is not listed there;
  - the timeline's `span` has `min` > `max`;
  - a calendar breaks a computability rule of [Calendars](./calendars/definition.md): its months, weekdays, leap rules, bodies, its day (the world it is kept on has a mean solar day of at least a second), range, month lengths, intercalary order or alignment;
  - a local day that some calendar must compute (the day of every instant of the span, and every day of its range) falls outside −2³¹ + 1 to 2³¹ − 2, the days the engine can represent between its two sentinels.

A client MUST NOT write to a project it has refused to open.

## Warnings: the project opens

These problems can come from hand edits, merges or other clients. A reader MUST still open the project, and a writer that runs checks MUST record each problem as a warning entity with the rule id below. A reader that runs no checks MUST still keep the warning files it finds.

- A file whose name or folder doesn't match its header (`file.misplaced`).
- A reference to a uuid that doesn't exist or is of the wrong type, or a two-way link whose sides disagree (`reference.broken`).
- A loop in the place hierarchy (`place.cycle`), among bodies' parents (`body.cycle`) or among saved filters (`filter.cycle`).
- A cycle in the binding graph (`binding.cycle`), or a binding chain longer than `settings.chainLimit` (`binding.chainLimit`).
- Any other rule in the [registry](../requirements/checks.md#rule-registry).

[Checks](../requirements/checks.md) gives the exact condition, subjects and rule id of each. Lorebat [doesn't run checks yet](../requirements/checks.md).

Commands that would create any of these through an edit are refused by the engine as structural rules, as the Engine Boundary spec describes. The warnings only exist for files that arrive already broken.
