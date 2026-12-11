# Lorebat documentation

| Folder | Holds |
| --- | --- |
| [`format/`](./format/README.md) | The on-disk project format. Normative: any client must follow it. |
| [`app/`](./app/README.md) | How Lorebat is built: engine, storage, protocol, window frame. |
| [`wiki/`](./wiki/pages.md) | The wiki: [pages](./wiki/pages.md), [editing](./wiki/editor.md), [live values](./wiki/live-values.md), [search](./wiki/search.md). |
| [`timeline/`](./timeline/view.md) | The timeline: [view](./timeline/view.md), [events](./timeline/events.md), [calendar editor](./timeline/calendar-editor.md). |
| [`astronomy/`](./astronomy/README.md) | The astronomy view and the physics behind it. |
| [`decisions/`](./decisions/README.md) | Resolved questions and why. |
| [`requirements/`](./requirements/README.md) | What isn't built yet, and the release plan. |

Outside `requirements/`, documents describe what exists. When a feature is built, move its description out of `requirements/` in the same change.

## Reading order

1. [Time points](./format/time-points.md) and the [data model](./format/data-model/README.md): what a project holds.
2. [Format](./format/README.md) and [calendars](./format/calendars/README.md): the exact rules.
3. [Architecture](./app/architecture.md): how the app is built around them.
4. The viewports: [wiki](./wiki/pages.md), [timeline](./timeline/view.md), [astronomy](./astronomy/README.md).
