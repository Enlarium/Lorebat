# Events: unbuilt features

General events with a name, category, tags, description, start and end are [built](../timeline/events.md). The rest isn't.

## Participants and places

- **Participants:** links to existing people or generic entities. Adding a participant who doesn't exist creates a stub person when the event is committed, after the user confirms.
- **Locations:** links to places. Filtering by a place includes every place within it, at any depth. Typing a new place name creates a stub place when the event is committed, after the user confirms.

## Births and deaths

- Every person has exactly one birth event and one death event, created automatically.
- They carry the same data as any other event and can use any time point state.
- **Defaults:** birth is unknown; death is future-indeterminate. A project setting (`settings.defaultDeathState`, changed by `settings.setDefaultDeathState`) can make unknown the default for death instead.
- **Deleting** a birth or death sets it to unknown.
- **Creating** a birth or death manually requires a person, creating one if necessary. If that person already has one, the user is prompted to cancel or replace it.

A birth or death that duplicates an existing one raises the `replaceBirthDeath` confirmation: replace or cancel.

## Approximate entry

The user gives a midpoint and a radius in calendar units (within the year, month or week). The span runs from the midpoint shifted back by the radius to the midpoint shifted forward by it. It is symmetric in calendar units even when that is not symmetric in days. It is stored as a bounded point; the editor may show a symmetric span as "midpoint ± radius" again ([decision](../decisions/format.md#approximate-entry-metadata)). It needs [time differences](./time-differences.md).
