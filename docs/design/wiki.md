# Wiki — Design Spec

Dec 7, 2026 · @Xav

## Overview

The wiki is the viewport for prose. It holds Markdown articles about the project's people, places, events and reserved entities, and about generic entities such as objects, species or philosophies. It is linked to the timeline and the family tree through entity links and the shared cursors.

- **One article per entity, at most.** A person, place, event, organization, state or language can have one article. A generic entity *is* an article, with no subject.
- **Prose here, data elsewhere.** Dates, relationships and place parents live in their entities and are shown on the article page as a structured panel, computed fresh every time. They are never copied into the body.
- **Links by uuid.** Bodies link to entities with `[[<uuid>]]` or `[[<uuid>|<label>]]`, so renaming never breaks a link. The editor lets the user type names and writes the uuids for them.
- **No organization beyond links.** The MVP has no categories, tags or article hierarchy. The home page, the sidebar and backlinks are the ways to find articles, along with search.

What is stored, and the exact body and link rules, are in the format: [data model](../format/data-model.md#article) and [specification](../format/specification.md#article-bodies). This document covers how the wiki behaves.

## Pages

### Page anatomy

```
┌ header ─────────────────────────────────────────────┐
├ sidebar ──┬ title · aliases · [timeline] [tree] [edit]┤
│           │ ┌ structured panel ─┐                     │
│ [[…]]     │ │ born, died, age   │  body               │
│ [[…]]     │ │ relationships …   │                     │
│           │ └───────────────────┘                     │
│           ├ what links here ──────────────────────────┤
└───────────┴───────────────────────────────────────────┘
```

- **Header and sidebar.** The bodies of the articles that `wiki.json` names as `header` and `sidebar`, if any, are shown on every page. They are ordinary articles, edited like any other, and are normally generic. They hold navigation links, a project banner and so on.
- **Title.** The subject's `name`, or a generic article's `title`. Aliases are shown under it.
- **Structured panel.** Only on pages with a subject. See [below](#structured-panels).
- **Body.** The rendered Markdown, with entity links resolved.
- **What links here.** Every article whose body links to this page's article or to its subject, by title, in alphabetical order.
- **Home.** The article `wiki.json` names as `home`. A new project creates it as a generic article titled "Home". It can be changed to another article but never removed, and it can't be deleted while it is home.

### Pages for entities without an article

Every person, place, event, organization, state and language has a page, whether or not it has an article. Without one, the page is **virtual**: title, aliases, structured panel and backlinks, with a **Create article** button where the body would be. Creating the article keeps the page where it is and opens the editor.

So a link to an entity always leads somewhere useful, and the user never has to create an empty article just to have a page.

### Structured panels

The panel shows the subject's full history, and marks what holds at the reference cursor: the inspection cursor if there is one, otherwise the current day. Moving the cursor updates the marks; it never hides anything.

| Subject | Panel | At the cursor |
| --- | --- | --- |
| Person | Birth and death, with their places. Every relationship, grouped by kind, with its other participants, its bounds and its effective end (ended, widowed). Every event they take part in, as a short dated list. | Age or age range. Which relationships hold (yes, or maybe for a bounded edge), marked "now". "Not yet born" or "dead" when the cursor is outside the lifetime. |
| Place | Parent places, child places. Events located here or in a descendant place. | The events in progress, marked "now". |
| Event | Start and end, category, tags, participants with roles, places. Its recurrence, if it is an instance. The relationships it bounds. | Relative display ("3y ago", "Future"). |
| Organization, state, language | Events and relationships they take part in. | As for a person's relationships. |

- Dates use the calendar the view shows, as in the timeline. Relative display and ages follow [Display values](./timeline-system.md#display-values) and [Age](./timeline-system.md#age).
- Every name in the panel is an entity link. Every date opens the timeline at that day.
- Relationships use the same yes, no or maybe evaluation as the family tree (`relationships.at`). The panel just lists all of them instead of one day's snapshot.

### Links in the rendered body

| Target | Shown as | Clicking it |
| --- | --- | --- |
| A person, place, event, organization, state, language or article | Its label, or its current display name | Opens its page, real or virtual |
| Any other existing entity (a calendar, a binding, a saved filter…) | Its label, or its name if it has one, or the type, styled as plain text | Selects it in the viewport that owns it, where there is one |
| A uuid that names no entity | Its label, or the raw uuid, styled as missing | Nothing. The link stays, in case the entity comes back (from git, say) |

A link to a missing entity raises no warning. Unlike references, body links are the user's prose, and a dead link in prose is not a broken project.

## Viewport links

- **To the timeline.** From a person, place, organization, state, language or generic article: open the timeline with a strand filtered to that participant or place. From an event: select it in the timeline and scroll to it.
- **To the family tree.** From a person: open the tree rooted at them.
- **Into the wiki.** Wherever the timeline, family tree or warnings list shows an entity, "Open in wiki" opens its page.
- **The cursors** are shared with the other viewports, as everywhere else. The wiki has no cursor control of its own beyond the shared date box.

## Editing

### The editor

- **Source and preview.** The body is edited as Markdown source, beside a live preview rendered exactly as the page would be. There is no rich-text mode in the MVP.
- **Link autocomplete.** Typing `[[` opens a search over entity names, aliases and article titles. Picking a result writes `[[<uuid>]]`, or `[[<uuid>|<typed text>]]` when the typed text differs from the display name, so "the Vale" can link to The Vale.
- **Readable source.** In the source, the editor shows each link's uuid folded to the target's display name, so the text stays readable. Saving writes the uuid form.
- **Titles and aliases** are edited in the page header. For an article with a subject, they edit the subject's `name` and `aliases`.

### Commits

Typing is a local gesture, like dragging a cursor: keystrokes stay in the UI and never cross the engine boundary.

- **When.** One `article.setBody` is sent 1 s after the user stops typing, when the editor loses focus, on Ctrl+S, and before the page is left. Autosave then writes it, as for every commit ([Autosave](./engine-boundary.md#autosave)).
- **Undo.** Inside the editor, Ctrl+Z is the text editor's own undo. Outside it, each `article.setBody` is one step of project history, like any command.
- **Normalisation.** The engine converts CRLF to LF and ensures one trailing LF. An empty body deletes the `.md` file.
- **External changes.** A `.md` file edited outside the app is an external change like any other, with the same reload-or-overwrite choice ([External changes](./engine-boundary.md#external-changes)).

### Creating articles

- **From the wiki:** "New article" creates a generic article and asks for its title.
- **From a virtual page:** "Create article" creates an article with that subject.
- **From a link being typed:** when autocomplete finds nothing, it offers to create a generic article with the typed text as its title, and links to it.
- **Duplicate titles** are allowed, as duplicate names are. Autocomplete and search show each result's type and, for people, their lifetime, to tell them apart.

### Subjects

- **Attaching a subject** to a generic article turns it into that entity's article. Its `title` and `aliases` are dropped, and the editor offers to add them to the entity's aliases. It is refused if the entity already has an article.
- **Detaching the subject** turns the article into a generic one, with the entity's `name` as its title and the entity's `aliases` copied.
- Creating a person, place or event never creates an article. Its page stays virtual until the user writes one.

### Deleting

| Deleting | Consequence | Prompt |
| --- | --- | --- |
| An entity that has an article | The article is deleted with it, or kept as a generic article (title ← the entity's name, aliases ← its aliases) | `orphanArticle`: delete article, keep as generic, cancel |
| A generic article that is an event or relationship participant | Removed from those participants | `removeParticipant`: lists the events and relationships, confirm |
| The home article | Refused, until another article is home | — |
| The header or sidebar article | `wiki.json` loses that field | `clearWikiRole`: confirm |
| Any article that other bodies link to | Those links show as missing | None. The page's "what links here" list warns before the user deletes |

## Search

One search box serves the wiki, link autocomplete and the viewports' "find" boxes. It runs in the engine (`search`).

- **Matching.** Case- and diacritic-insensitive substring match on names, aliases, titles and body text. Entity links in bodies match as their display names, not as uuids.
- **Ranking.** Matches in a name or title first, then in an alias, then in the body. Ties go to the shorter title, then alphabetically.
- **Results** show the type, the matching alias or a body excerpt, and for people their lifetime. Filtering by type is optional.
- **Scope.** Every person, place, event, organization, state, language and article. Calendars, filters and the like are found in their own viewports.

## Engine

The commands and queries are listed in the [Engine Boundary](./engine-boundary.md#commands) spec. In short:

- **Link index.** On load and after every commit that changes a body, the engine parses entity links and keeps a forward and backward index (article → uuids it links to, uuid → articles linking to it). It is derived and never stored.
- **Search index.** Built on load and kept up to date the same way. A plain folded-text scan is the starting point; an inverted index can come later behind the same query, measured as for [subscriptions](./engine-boundary.md#subscriptions).
- **Rendering** is done in the UI, from the body and the resolved links that `article.page` returns. Markdown parsing for display does not cross the boundary; link parsing in the engine uses the same grammar, in a pure module the UI imports.

## Out of scope for the MVP

- Images or other files stored in the project.
- Categories, tags, namespaces or an article tree.
- Templates, transclusion and infobox syntax in bodies. The structured panel takes the infobox's role.
- Per-article history and diffs. Long-term history is git.
- WYSIWYG editing.
- Sections that are visible only at some cursor dates (spoiler or "as of" text). This leans on narrative order, which is out of scope.

## Draft status

The first implementation covers the wiki alone, end to end: engine, client, storage adapter and UI. What it leaves out, and why:

- **Dates in structured panels** are shown on the counter, as time since t = 0, and nothing is marked at the cursor (ages, "now", relative display). A display calendar for the wiki is still to come.
- **Viewport links** (open in timeline, open in tree) are absent, since those viewports are.
- **`orphanArticle`** isn't raised: there are no commands yet that delete a person, place, event or reserved entity.
- **Checks** don't run, so no warning files are created or changed. A project with warnings keeps them as they are, as a reader that runs no checks must.
- **Search results** don't show people's lifetimes (calendars again).
- **One project at a time** in the app shell, though each project already has its own worker, client and adapter.
- **Deleting a generic article** that would leave a relationship with fewer than two participants is refused, since the schema requires two. The design doesn't cover this case yet.
- **The storage adapter** reads the root and one folder level only. A subfolder inside a typed folder, which the format makes fatal, isn't seen.

## Resolved questions

Recorded in the [decision log](../decisions.md):

- [Entity link syntax](../decisions.md#entity-link-syntax): `[[<uuid>]]` and `[[<uuid>|<label>]]`.
- [Markdown dialect](../decisions.md#markdown-dialect): GFM without raw HTML; no stored images.
- [Article titles](../decisions.md#article-titles): the subject's name wins; only generic articles have a title and aliases.
- [Deleting an article's subject](../decisions.md#deleting-an-articles-subject): ask, delete or keep as generic.
- [Structured panels and the cursor](../decisions.md#structured-panels-and-the-cursor): full history, marked at the cursor.
- [Body editing](../decisions.md#body-editing): source and preview, committed on pause.
- [Wiki header and sidebar](../decisions.md#wiki-header-and-sidebar): ordinary articles shown on every page.
- [Article organization](../decisions.md#article-organization): none in the MVP.
