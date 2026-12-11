# Window frame

The shell around the viewports (`packages/ui/src/shell.ts`, drawn in `layout.png`). Fixed places for navigation, editing and status mean switching viewports moves nothing but the content.

```
[icon] [project]  [< >]  [ search ]                    [View | Edit]
File | Wiki | Astronomy | Timeline
Editors, Viewers, Calculators | Display (the active viewport) | Open entry
status bar: save state, history
```

- **Top bar.** The app icon, the project name, back and forward (browser history), one [search](../wiki/search.md) box (Ctrl+K; results at `#/search/…`) and a View/Edit switch.
- **Menu bar.** A File menu (save, undo, redo, close project), then one tab per viewport.
- **Left column.** The active viewport's inspectors, editors, viewers and calculators. Its right edge drags it between icons with names and icons alone.
- **Right column.** The entry chosen, hidden while none is open. Its × closes it, and its left edge drags to share the width with the display (kept in the browser; a double-click resets it).
- **View Mode** leaves out editors and closes an open one, hides the left column when nothing else is listed, and closes the wiki's article editor and hides its page actions. Inspectors stay and only show: the timeline's Event inspector reads the selected event. It is a browser preference, not project data.
- **Toolbar.** The viewport's control bar spans the display and the right column, so opening or resizing an editor never reflows it; a window too narrow for it scrolls it sideways.
- **Scrolling.** The frame fills the window, and each column scrolls on its own.
- **Routes.** `#/t…` is the timeline, `#/a…` astronomy, anything else the wiki.
- **Feedback.** The start screen and status bar link to GitHub issue forms.
