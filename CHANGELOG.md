# Changelog

The app version is separate from the project format version ([decision](./docs/decisions/format.md#app-version-and-format-version)).

## Unreleased

- The View/Edit selectors in the top bar and utility headers are now single buttons that switch modes, like the light/dark button.
- A draft family tree: the `familyTree.at` query and a Family tree tab, with adding people and relationships.
- Inspectors, editors, viewers and calculators are one type, the [utility](./docs/app/utilities.md), with the same header, View/Edit toggle, ×, and Save, Revert and Delete footer in every viewport. Every inspector with an edit part now has a View/Edit toggle in Edit Mode.

## 0.1.1 (2026-12-11)

Project format support is unchanged from 0.1.0.

- Browsers that can't open a folder, such as Firefox, Safari and Brave, can keep projects in browser storage, and import and download them as zip files.

## 0.1.0 (2026-12-11)

The first tagged preview of what works. It reads and writes project format 0.0.10, and reads 0.0.9.

**No compatibility promise.** A later version may not open projects made with this one, so keep project folders in git.

It needs a Chromium-based browser.

### Included

- Wiki: articles, links, live values, aliases, search, and header, sidebar and home pages.
- Astronomy: star systems, bodies, a 3D view and orrery, the sky, and calculators.
- Calendars: create, copy, edit and delete.
- Timeline: zoomable view, and general events.

### Not yet included

- Creating or editing people, places, organizations, relationships, bindings, recurrences or filters.
- Checks and warnings.
- A family tree.
- Editing calendars with mean intercalation.
- Moving bound events: the anchor of a move binding can't be edited.
