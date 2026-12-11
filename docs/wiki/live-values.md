# Live values

An article can take a value from the project, so that "a day lasts 24 h" stays true when the planet is changed. The user sees a dotted path, `astronomy.Sun.mass`; the body stores `[[<uuid>#mass]]` ([specification](../format/article-bodies.md#entity-links)), so renaming never breaks it.

| Path | Fields |
| --- | --- |
| `astronomy.<body>` | `day`, `year`, `yearInDays` (the year in the body's own solar days), `month` (a moon's), `mass`, `radius`, `gravity`, `distance`, `temperature` (surface where there is one) |
| `calendar.<name>` | `weekday.N`, `month.N` (the Nth of the calendar's list), `daysPerWeek`, `monthsPerYear` (without leap and intercalary months), `daysPerYear` (mean) |
| `calendar.<name>`, at the cursor | `today`, `todayWeekday`, `todayMonth`, `todayYear` |
| `people.<name>`, at the cursor | `age` |
| `events.<name>` | `start` |

- **Cursor and calendar.** "At the cursor" is the inspection cursor if there is one, otherwise the current day. `age` and `start` are written in the wiki's calendar. Both are picked in the wiki's toolbar (`view.setCursors`, `view.setDisplay`); until a calendar is picked it is the timeline's. On the counter, ages are in Julian years.
- **Age** follows [Age](../format/calendars/age.md). It stops at death, is a range when the birth or death is bounded, and reads "not yet born" before the birth.
- **Writing one.** Type `[[` and the path. Autocomplete completes the namespace, then the entity, then the field, showing each value. A path typed whole and closed with `]]` is converted when exactly one entity answers to it, and otherwise stays as text. In the source the editor shows the whole reference as its path.
- **Shown** as the value itself, linked to the entity's page where it has one, with the path as its tooltip. A value that can't be had shows as missing.
