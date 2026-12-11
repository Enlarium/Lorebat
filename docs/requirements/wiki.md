# Wiki: unbuilt features

What the [wiki](../wiki/pages.md) doesn't do yet.

## Structured panels at the cursor

Panels show the subject's full history, and mark what holds at the reference cursor (the inspection cursor if there is one, otherwise the current day). Moving the cursor updates the marks; it never hides anything. Today dates are counter values and nothing is marked.

| Subject | At the cursor |
| --- | --- |
| Person | Age or age range. Which relationships hold (yes, or maybe for a bounded edge), marked "now". "Not yet born" or "dead" when the cursor is outside the lifetime. A person's relationships are grouped by kind, with their bounds and effective end (ended, widowed). |
| Place | The events in progress, marked "now". |
| Event | Relative display ("3y ago", "Future"). |
| Organization, state, language | As for a person's relationships. |

- Dates use the calendar the view shows. Relative display and ages follow [relative dates](./relative-dates.md) and [age](../format/calendars/age.md).
- Every date opens the timeline at that day.
- Relationships use the same evaluation as the [family tree](./family-tree.md).

## Viewport links

- **To the timeline.** From a person, place, organization, state, language or generic article: open the timeline with a strand filtered to that participant or place. From an event: select it and scroll to it. The page head carries timeline and family tree buttons.
- **To the family tree.** From a person: open the tree rooted at them.
- **Into the wiki.** Wherever the timeline, family tree or warnings list shows an entity, "Open in wiki" opens its page.
- **Links to other entities** (a calendar, a binding, a saved filter) select them in the viewport that owns them. Today they are plain text.

## Search

- Results for people show their lifetime, and autocomplete uses it to tell duplicate names apart.
- The one search box also serves the viewports' "find" boxes; today it finds wiki pages only.

## Deleting

- Deleting an article's subject asks what to do with the article ([entities](./entities.md)).
- Deleting a generic article that would leave a relationship with fewer than two participants is refused, since the schema requires two. The design doesn't cover this case yet.
