# Editing articles

## The editor

- **Source and preview.** The body is edited as Markdown source, beside a live preview rendered exactly as the page would be. There is no rich-text mode in the MVP.
- **Link autocomplete.** Typing `[[` opens a search over entity names, aliases and article titles. Picking a result writes `[[<uuid>]]`, or `[[<uuid>|<typed text>]]` when the typed text differs from the display name, so "the Vale" can link to The Vale.
- **Readable source.** In the source, the editor shows each link's uuid folded to the target's display name, so the text stays readable. Saving writes the uuid form.
- **Titles and aliases** are edited in the page header. For an article with a subject, they edit the subject's `name` and `aliases`.

## Commits

Typing is a local gesture, like dragging a cursor: keystrokes stay in the UI and never cross the engine boundary.

- **When.** One `article.setBody` is sent 1 s after the user stops typing, when the editor loses focus, on Ctrl+S, and before the page is left. Autosave then writes it, as for every commit ([Autosave](../app/storage.md#autosave)).
- **Closing the tab** while some text is uncommitted sends it and asks before leaving.
- **Failure.** A commit that fails is reported, and the next one sends the text again. If the editor closes with text that still can't be committed, the error box shows it with a button to copy it. It is held in memory only, since [no project data is kept outside the project folder](../format/project-layout.md#isolation), so closing the tab asks first until the box is dismissed.
- **Undo.** Inside the editor, Ctrl+Z is the text editor's own undo. Outside it, each `article.setBody` is one step of project history, like any command.
- **Normalisation.** The engine converts CRLF to LF and ensures one trailing LF. An empty body deletes the `.md` file.
- **External changes.** A `.md` file edited outside the app is an external change like any other, with the same reload-or-overwrite choice ([External changes](../app/storage.md#external-changes)).

## Creating articles

- **From the wiki:** "New article" creates a generic article and asks for its title.
- **From a virtual page:** "Create article" creates an article with that subject.
- **From a link being typed:** when autocomplete finds nothing, it offers to create a generic article with the typed text as its title, and links to it.
- **Duplicate titles** are allowed, as duplicate names are. Autocomplete and search show each result's type.

## Subjects

- **Attaching a subject** to a generic article turns it into that entity's article. Its `title` and `aliases` are dropped, and the editor offers to add them to the entity's aliases. It is refused if the entity already has an article.
- **Detaching the subject** turns the article into a generic one, with the entity's `name` as its title and the entity's `aliases` copied.
- Creating an entity never creates an article. Its page stays virtual until the user writes one.

## Deleting

| Deleting | Consequence | Prompt |
| --- | --- | --- |
| An event or body that has an article | The article is kept as a generic article (title ← the entity's name, aliases ← its aliases) | The entity's own confirmation, if any |
| A generic article that is an event or relationship participant | Removed from those participants | `removeParticipant`: lists the events and relationships, confirm |
| The home article | Refused, until another article is home | — |
| The header or sidebar article | `wiki.json` loses that field | `clearWikiRole`: confirm |
| Any article that other bodies link to | Those links show as missing | None. The page's "what links here" list warns before the user deletes |
