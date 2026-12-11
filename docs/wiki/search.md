# Search

One search box serves the whole app, and link autocomplete uses the same query (`search`), which runs in the engine.

- **Matching.** Case- and diacritic-insensitive substring match on names, aliases, titles and body text. Entity links in bodies match as their display names, not as uuids.
- **Ranking.** Matches in a name or title first, then in an alias, then in the body. Ties go to the shorter title, then alphabetically.
- **Results** show the type, the matching alias or a body excerpt. Filtering by type is optional.
- **Scope.** Every person, place, event, organization, state, language, body and article. Calendars, filters and the like are found in their own viewports.

## Indexes

- **Link index.** On load and after every commit that changes a body, the engine parses entity links and keeps a forward and backward index (article → uuids it links to, uuid → articles linking to it). It is derived and never stored.
- **Search index.** A plain folded-text scan, rebuilt when the project changes.
- **Rendering** is done in the UI, from the body and the resolved links that `article.page` returns. Markdown parsing for display doesn't cross the boundary; link parsing uses the same grammar as the engine, in a pure module the UI imports.
