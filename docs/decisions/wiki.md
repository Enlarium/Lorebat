# Decisions: wiki

## Entity link syntax

*Dec 7, 2026 · [specification](../format/article-bodies.md#entity-links), [wiki](../wiki/pages.md#links-in-the-rendered-body)*

- **Question.** Links are parsed from article bodies, but no syntax was defined, and the fixture linked by name (`[[Valehold]]`). How are body links written?
- **Decision.** `[[<uuid>]]` or `[[<uuid>|<label>]]`. With no label, the target's current display name is shown. The editor autocompletes names into uuids and shows the uuids folded to names in the source.
- **Why.** Links by name break on rename and are ambiguous when names repeat, which is what uuids exist to prevent. A label-less form lets renames flow into prose; a label covers inflection ("the Vale"). A standard `[label](../lorebat:uuid)` link would always store the label, so it would go stale.
- **Details.** The uuid is lowercase. The label is plain text up to the next `]]`, on one line. `[[` is literal inside code and when escaped as `\[[`. Malformed links are literal text. Links may point to any entity type, and a link to a missing uuid raises no warning.

## Markdown dialect

*Dec 7, 2026 · [specification](../format/article-bodies.md#markdown-dialect)*

- **Question.** Which Markdown do bodies use, and can they hold HTML or images?
- **Decision.** GitHub Flavored Markdown. Raw HTML is shown as literal text. Images may only point to external `http(s)` URLs; the project folder holds no image files.
- **Why.** GFM has a full spec, so two clients render the same way, and it has tables. Without HTML there is nothing to sanitize and nothing that renders differently between clients.
- **Later.** Local images would add an `assets/` folder with its own layout and orphan rules, in a later format version.

## Deleting an article's subject

*Dec 7, 2026 · [wiki](../wiki/editor.md#deleting), [engine boundary](../app/commands.md#confirmation)*

- **Question.** What happens to an article when its person, place, event or reserved entity is deleted?
- **Decision.** The engine asks (`orphanArticle`): delete the article too, or keep it as a generic article whose title and aliases are the entity's name and aliases.
- **Why.** Deleting silently can lose a lot of prose; keeping silently leaves stray articles. Kept, the article also keeps the links that point to it working.
- **Related.** Deleting a generic article that is a participant asks too (`removeParticipant`), and the home article can't be deleted.

## Structured panels and the cursor

*Dec 7, 2026 · [wiki](../wiki/pages.md#structured-panels)*

- **Question.** Do the data panels on article pages follow the shared cursor?
- **Decision.** They show the full history and mark what holds at the reference cursor: age, current relationships, events in progress.
- **Why.** An article is a reference page, so it shouldn't hide the past or the future; the family tree already gives the one-day snapshot. Marks still make the cursor useful in the wiki.

## Body editing

*Dec 7, 2026 · [wiki](../wiki/editor.md)*

- **Question.** How are bodies edited, and how does typing fit commands and undo?
- **Decision.** Markdown source with a live preview and `[[` autocomplete; no WYSIWYG in the MVP. Typing is a local gesture. One `article.setBody` is sent after 1 s without typing, on blur, on Ctrl+S and before leaving the page.
- **Why.** Source editing keeps the stored Markdown exactly what the user wrote. Committing per pause rather than per keystroke keeps project history usable, while the text editor's own undo covers single keystrokes.

## Live values

*Dec 11, 2026 · [wiki](../wiki/live-values.md), [specification](../format/article-bodies.md#entity-links)*

- **Question.** How does an article state a fact about the world, such as the length of a day, without it going stale?
- **Decision.** A reference written as a dotted path (`astronomy.Sun.mass`) and stored as `[[<uuid>#<field>]]`, resolved when the page is built. Values may depend on the cursor and the wiki's own display calendar.
- **Why.** The path reads as what it means, and the uuid survives renaming, as links do. Extending the link syntax keeps one grammar, one backlink index and one editor behaviour.

## Wiki header and sidebar

*Dec 7, 2026 · [data model](../format/data-model/project.md#wiki-root-wikijson), [wiki](../wiki/pages.md#page-anatomy)*

- **Question.** What are `wiki.json`'s `header` and `sidebar`?
- **Decision.** Ordinary articles whose bodies are shown above and beside every page. `home` stays required, and a new project creates it.
- **Why.** Navigation written as an article needs no extra format or editor, and it uses the same links.

## Article organization

*Dec 7, 2026 · [wiki](../requirements/mvp.md#out-of-scope)*

- **Question.** Do articles get categories, tags or a hierarchy?
- **Decision.** Not in the MVP. Articles are found through links, backlinks, the home page, the sidebar and search.
- **Why.** As with event categories, a registry adds format surface the MVP doesn't need yet.
- **Later.** Article tags could be added as an optional `tags` field, derived into a list as event tags are.

## Remote images load

*Dec 11, 2026 · [article bodies](../format/article-bodies.md)*

- **Question.** Remote images expose the reader's IP address to their host. Block them, ask first, or load them?
- **Decision.** Load them, with `referrerpolicy="no-referrer"`. The README says what is exposed.
- **Why.** This is a personal tool, so images are normally ones the author added. Blocking would leave articles with no images, since projects hold no image files. A client may decline to load them, so this can be tightened without a format change.
- **Consequence.** The content security policy must allow images from any HTTPS site.
