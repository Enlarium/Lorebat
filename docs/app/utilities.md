# Utilities

A **utility** is anything the left column lists and the right column shows: an inspector, an editor, a viewer or a calculator. They are specializations of one type (`packages/ui/src/utility/`), so they open, resize, close, switch between viewing and editing, and save the same way, and a change to that behaviour or to a component below changes every utility at once.

## What every utility does

The frame (`utility/frame.ts`) draws all of this. A utility supplies content and says what it can do; it never draws these itself.

- **Opens** from its entry in the left column; choosing it again closes it. Entries are grouped by kind.
- **Shows** in the right column. Dragging its left edge makes it wider or narrower, sharing the width with the display (kept in the browser; a double-click resets it).
- **Header.** Its icon and name, then, on the right, the View/Edit toggle (when it has one) and the ×.
- **Subject.** What is open (the event's name, the body's type and name) shows under the header.
- **Footer.** Save, Revert, Delete and the utility's own buttons (links out, "Clear selection", "Create event"). It is hidden when it has nothing to show.
- **Waits while you type.** Data that changes under a field being typed in is applied when focus leaves the panel (`utility/stale.ts`).

## Kinds

| Kind | View part | Edit part | View/Edit toggle | In View Mode |
| --- | --- | --- | --- | --- |
| Inspector | yes: reads the selection | optional | yes, if it has an edit part and the app is in Edit Mode | offered, view only |
| Editor | no | yes | none: always editing | not offered; an open one closes |
| Viewer | yes | no | none | offered |
| Calculator | yes: inputs and live results | no | none | offered |

A calculator's inputs never change the project, so they are not editing. The app-wide View/Edit button in the top bar gates every toggle: in View Mode no utility edits and no toggle shows. In Edit Mode an inspector remembers its tab for the session; it opens on `defaultTab` (Edit unless it says View, as the astronomy inspectors do).

## Saving

An edit part commits one of two ways, declared as `commit`:

- **`live`**: each field commits as it changes (Event, Person, System). The footer has no Save or Revert, only Delete and the utility's own buttons.
- **`draft`**: the part edits a draft (Body, Calendars, Timeline span). The utility reports `state()`: `dirty`, `valid` and a message. Save is enabled when dirty and valid, Revert when dirty, and the message shows above the buttons while the draft is invalid. `save()` returns whether it saved.

**Delete** is offered when `remove()` returns something. It carries its label ("Delete", "Clear dates"), an optional confirmation, and what to run.

## Components

What a utility is built from. Each is a function in `packages/ui/src/ui/` (or its current home, noted) that returns DOM built with `h()`. A utility picks from this list before drawing its own.

| Component | Contract | Where |
| --- | --- | --- |
| **Field row** | A label and its controls. The label may be a help label. | `ui/form.ts` `field` |
| **Help label** | A field's name that opens its help card: what it means, the formula, a source. | `astronomy/field-help.ts` |
| **Inputs** | Text, whole number, select, checkbox, textarea, button. Each reports through a callback; the utility decides when to commit. | `ui/form.ts` |
| **Validated entry** | An input that parses its text and shows why it can't be used. Invalid entries are marked and, in a draft utility, disable Save. | `ui/form.ts` `intInput`; `astronomy/quantity.ts` `parseQuantity`; `ui/message.ts` `validity` |
| **Quantity entry** | A number with a unit, converting between units. | `astronomy/quantity.ts` |
| **Time-point entry** | A moment in the shown calendar: exact, or uncertain with bounds. | `timeline/time-point-input.ts` |
| **Pin** | Marks a value the user fixed against one the model defaults or solves; clicking unpins. | `astronomy/fields.ts` |
| **Facts table** | Label and value rows, read-only. | `ui/table.ts` `facts`; `astronomy/derived-table.ts` for a body's sheet |
| **Link** | To an entity's wiki page. Links to entities in other viewports select them there. | `ui/link.ts` |
| **Entity picker** | Chooses an entity from a list, or names a new one to create when the utility commits. | `ui/entity-picker.ts` |
| **List editor** | Rows that can be added, removed and reordered. | `ui/form.ts` `listEditor` |
| **Messages** | A note, a validity line, and the loading and empty states. | `ui/message.ts` |
| **Dialogs** | Confirm, prompt and choose. Raw `window.confirm` and `window.prompt` are not used. | `ui/dialog.ts`, `ui/form.ts` `choose` |
| **Section** | A titled group (`h3`) within a part. | plain `section` with `h3` |
| **View/Edit button** | One button showing the mode in use, which switches to the other; in the top bar and the utility header. | `ui/mode-toggle.ts` |
| **Date controls** | The shown instant as a button or readout. | `date-button.ts`, `date-readout.ts` |
| **Warnings list** | Checks by tier, with the dismissable and undismissable told apart ([checks](../requirements/checks.md)). | astronomy sheet; not yet shared |

Called for by the specs and not yet built: **tag and chip lists** (events' tags, places, categories), and the **relationship list** with each relationship's marks at the cursor (yes, no or maybe, and why it ended; [family tree](../requirements/family-tree.md), [wiki panels](../requirements/wiki.md)). When one is built it goes in `ui/` and in this table.

## Adding a utility

1. Build its parts: an object with an `element` and a `refresh()` that draws it. The view part reads; the edit part edits.
2. Describe it: `id`, `label`, `kind`, `icon`, and the parts its kind allows. A draft utility adds `commit: "draft"`, `state()`, `save()` and `revert()`.
3. Add what the frame draws for it: `subject()`, `actions()`, `remove()`. It calls the `update` it gets from `bind()` when these change.
4. List it in its viewport's `UtilityHost`. The host throws on a utility whose parts don't fit its kind.

## Utilities today

| Viewport | Utility | Kind | Commits |
| --- | --- | --- | --- |
| Timeline | Event | inspector | live |
| Timeline | Timeline (span) | editor | draft |
| Timeline | Calendars | editor | draft |
| Astronomy | System | inspector | live |
| Astronomy | Body | inspector | draft |
| Astronomy | Distance, Sky position, Occultations | calculator | none |
| Family tree | Person | inspector | live |
