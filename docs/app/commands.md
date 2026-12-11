# Commands

A command is the only way to change the project.

## Intent, not patches

Commands describe what the user meant, not which fields change. The engine works out the consequences, such as clearing relationship bounds or re-snapping aligned calendars.

| Area | Commands |
| --- | --- |
| Wiki | `article.create`, `article.setBody`, `article.setTitle`, `article.setAliases`, `article.setSubject`, `article.delete`, `wiki.setHome`, `wiki.setHeader`, `wiki.setSidebar` |
| Events | `event.create`, `event.setName`, `event.setStart`, `event.setEnd`, `event.setDetails`, `event.delete` |
| Calendars and timeline | `calendar.create`, `calendar.edit`, `calendar.delete`, `timeline.setSpan` |
| Bodies | `body.create`, `body.edit` (the whole stored state), `body.setParent` (refuses loops and a parent for a central body), `body.convert` (a star to a white dwarf, neutron star or black hole; any body to a ring about its orbit), `body.delete` |
| View | `view.setDisplay`, `view.setCursors` |
| History | `history.undo`, `history.redo` |

Body commands take an optional calendar-edit `mode`, needed when they move calendars. One command is one **transaction**, and one transaction is one undo step.

## Results

| Result | Meaning |
| --- | --- |
| `committed { revision, created, changed, deleted, warnings }` | Applied. Lists the entity ids affected and the warnings raised, updated or cleared. |
| `needsConfirmation { token, prompt }` | Not applied yet; the user must confirm a consequence. |
| `rejected { reason, rule?, explanation, subjects }` | Refused: such as a loop of parents, or deleting the home article. |

## Confirmation

Changes that need the user's confirmation all use one two-phase pattern:

1. The UI sends the command.
2. If it has a consequence that needs confirming, the engine applies nothing and returns `needsConfirmation` with a `prompt`: a `kind` and the entity ids involved.
3. The UI shows the prompt in its own way. If the user agrees, it resends the same command with the `token`. If the user picks between options, the chosen option goes with it.

A token is valid only at the revision that issued it; after any other commit it is `staleToken`, and the UI sends the command again.

| Prompt kind | Raised by | Options |
| --- | --- | --- |
| `clearBounds` | Deleting an event that bounds relationships, begins a named era or has bindings (lists them) | Confirm |
| `shrinkRange` | A calendar edit, a body change that moves calendars, or a span change, that leaves exact points outside the timeline's span | Convert to indeterminate, cancel |
| `removeParticipant` | Deleting a generic article that is an event or relationship participant (lists them) | Confirm |
| `clearWikiRole` | Deleting the article `wiki.json` names as `header` or `sidebar` | Confirm |
| `deleteSubtree` | Deleting a body that other bodies orbit (lists them) | Delete them all, cancel |

Deleting the article that `wiki.json` names as `home` is `rejected`: another article must become home first.

The engine decides that a confirmation is needed and what it affects; the UI decides how to ask. The choice between **keep moments** and **keep labels** on a calendar edit is not a confirmation: it is an argument of `calendar.edit`, and an optional one of the body commands, since the user picks it as part of the edit. A body change that moves a calendar's day is a calendar edit of that calendar, and one that moves a year or month is a calendar edit of every mean calendar that follows them ([editing a calendar](../format/calendars/editing.md)); without a mode it is rejected with `needsMode`, and the client asks and sends it again.

## History

- The engine keeps an inverse patch for each transaction. `history.undo` and `history.redo` are commands, and each returns a `committed` result like any other.
- History is for the session only and is cleared on open. Long-term history comes from git.
- **View state.** `view.setDisplay` and `view.setCursors` are ordinary undo steps, since history restores whole entities ([intended otherwise](../requirements/cursors.md#remaining)).
