# MVP scope

The MVP (1.0.0) has these viewports, all linked through the shared cursors, plus [Astronomy](../astronomy/README.md), which is already built.

- **Timeline:** custom solar, lunar and lunisolar calendars with named eras, time points, events, births and deaths, [relationships](./relationships.md) and the events that bound them, [time differences](./time-differences.md), [bindings](./bindings.md), [recurring events](./recurrences.md), [cursors](./cursors.md), [warnings](./warnings.md) and the unknowns list, and the [timeline display](./timeline-display.md) with its strands and filters.
- **[Wiki](../wiki/pages.md):** Markdown articles, each optionally linked to one person, place, event or reserved entity, with links to any entity, plus search. Generic entities, such as objects and species, are articles with no link. Organizations, states and languages are reserved entity types: they have a name and an article, and can be participants, but have no fields of their own yet.
- **[Family tree](./family-tree.md):** relationships as they stand at the cursor's date, linking to the timeline and wiki.

## After the MVP

- **Conlangs.** The `language` entity type is reserved now, so articles and people can link to languages before the language tools exist.
- Fields for the reserved organization and state types (members, leadership, territory).
- A time-aware [place hierarchy](./places.md), evaluated at the cursor.
- A map viewport (far future).

## Out of scope

- Narrative order (chapters, flashbacks, reveals).
- Collaboration, sync and hosted storage.
- Browsers that can neither open a folder nor write to their [private file system](../app/storage.md#projects-in-the-browser).
- Exporting individual entities.

In the wiki, for the MVP:

- Images or other files stored in the project.
- Categories, tags, namespaces or an article tree.
- Templates, transclusion and infobox syntax in bodies. The structured panel takes the infobox's role.
- Per-article history and diffs. Long-term history is git.
- WYSIWYG editing.
- Sections that are visible only at some cursor dates (spoiler or "as of" text). This leans on narrative order.
