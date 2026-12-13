# Window frame

The shell around the viewports (`packages/ui/src/shell.ts`, drawn in `layout.png`). Fixed places for navigation, editing and status mean switching viewports moves nothing but the content.

```
[icon] [project]  [< >]  [ search ]                    [View/Edit] [theme]
File | Wiki | Astronomy | Timeline
Utilities | Display (the active viewport) | Open utility
status bar: save state, history
```

- **Top bar.** The app icon, the project name, back and forward (browser history), one [search](../wiki/search.md) box (Ctrl+K; results at `#/search/…`) and a View/Edit button, which shows the mode in use and switches to the other when pressed.
- **Menu bar.** A File menu (save, undo, redo, close project), then one tab per viewport.
- **Left column.** The active viewport's [utilities](./utilities.md): its inspectors, editors, viewers and calculators. Its right edge drags it between icons with names and icons alone.
- **Right column.** The open utility, hidden while none is open. Its header has the View/Edit toggle (when it has one) and the ×, its footer Save, Revert and Delete; its left edge drags to share the width with the display (kept in the browser; a double-click resets it). All of this is the same for every utility.
- **View Mode** leaves out editors and closes an open one, hides the left column when nothing else is listed, and closes the wiki's article editor and hides its page actions. Inspectors stay and show only their view part, with no toggle: the timeline's Event inspector reads the selected event. In Edit Mode an inspector with an edit part has the toggle. It is a browser preference, not project data.
- **Toolbar.** The viewport's control bar spans the display and the right column, so opening or resizing an editor never reflows it; a window too narrow for it scrolls it sideways.
- **Scrolling.** The frame fills the window, and each column scrolls on its own.
- **Routes.** `#/t…` is the timeline, `#/a…` astronomy, anything else the wiki.
- **Feedback.** The start screen and status bar link to GitHub issue forms.
