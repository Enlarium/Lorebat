# Wiki pages

The wiki is the viewport for prose. It holds Markdown articles about the project's people, places, events and reserved entities, and about generic entities such as objects, species or philosophies. It shares the project's cursors with the other viewports. What isn't built is in [wiki requirements](../requirements/wiki.md).

- **One article per entity, at most.** A person, place, event, organization, state or language can have one article. A generic entity *is* an article, with no subject.
- **Prose here, data elsewhere.** Dates, relationships and place parents live in their entities and are shown on the article page as a structured panel, computed fresh every time. They are never copied into the body.
- **Links by uuid.** Bodies link to entities with `[[<uuid>]]` or `[[<uuid>|<label>]]`, so renaming never breaks a link. The editor lets the user type names and writes the uuids for them.
- **No organization beyond links.** The MVP has no categories, tags or article hierarchy. The home page, the sidebar and backlinks are the ways to find articles, along with search.

What is stored is in the format: [Article](../format/data-model/world.md#article) and [article bodies](../format/article-bodies.md).

## Page anatomy

```
┌ header ─────────────────────────────────────────────┐
├ sidebar ──┬ title · aliases · [edit]              ┤
│           │ ┌ structured panel ─┐                     │
│ [[…]]     │ │ born, died, age   │  body               │
│ [[…]]     │ │ relationships …   │                     │
│           │ └───────────────────┘                     │
│           ├ what links here ──────────────────────────┤
└───────────┴───────────────────────────────────────────┘
```

- **Header and sidebar.** The bodies of the articles that `wiki.json` names as `header` and `sidebar`, if any, are shown on every page. They are ordinary articles, edited like any other, and are normally generic. They hold navigation links, a project banner and so on.
- **Actions.** Edit, Rename, Aliases, Attach or Detach subject, Wiki role and Delete, in a bar above the title.
- **Title.** The subject's `name`, or a generic article's `title`. Aliases are shown under it.
- **Structured panel.** Only on pages with a subject. See [below](#structured-panels).
- **Body.** The rendered Markdown, with entity links resolved.
- **What links here.** Every article whose body links to this page's article or to its subject, by title, in alphabetical order.
- **Home.** The article `wiki.json` names as `home`. A new project creates it as a generic article titled "Home". It can be changed to another article but never removed, and it can't be deleted while it is home.

## Pages for entities without an article

Every person, place, event, organization, state, language and body has a page, whether or not it has an article. Without one, the page is **virtual**: title, aliases, structured panel and backlinks, with a **Create article** button where the body would be. Creating the article keeps the page where it is and opens the editor.

So a link to an entity always leads somewhere useful, and the user never has to create an empty article just to have a page.

## Structured panels

The panel shows the subject's full history, computed fresh every time. Every name in it is an entity link. Dates are shown on the counter, as time since t = 0 ([dates at the cursor](../requirements/wiki.md#structured-panels-at-the-cursor) aren't built).

| Subject | Panel |
| --- | --- |
| Person | Birth and death, with their places. Every relationship, with its other participants and bounding events. Every event they take part in, as a short dated list. |
| Place | Parent places, child places. Events located here or in a descendant place. |
| Event | Kind, category, tags, start and end, subject, participants with roles, places, recurrence. The relationships it bounds. |
| Body | Type, what it orbits and what orbits it, physical values including the month, and traits. |
| Organization, state, language | Relationships and events they take part in. |

## Links in the rendered body

| Target | Shown as | Clicking it |
| --- | --- | --- |
| A person, place, event, organization, state, language, body or article | Its label, or its current display name | Opens its page, real or virtual |
| Any other existing entity (a calendar, a binding, a saved filter…) | Its label, or its name if it has one, or the type, styled as plain text | Nothing |
| A uuid that names no entity | Its label, or the raw uuid, styled as missing | Nothing. The link stays, in case the entity comes back (from git, say) |

A link to a missing entity raises no warning. Unlike references, body links are the user's prose, and a dead link in prose is not a broken project.

## All pages

A list of every page, filtered by type. Pages without an article are in italics.
