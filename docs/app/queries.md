# Queries

A query reads the project and changes nothing. Each is a pure function of the project at a revision and its arguments. Their argument and result types are in `packages/protocol`.

## Catalog

| Query | Returns |
| --- | --- |
| `wiki.info` | The project's name, the home, header and sidebar articles, and the undo state. |
| `article.page` | A page for an article or subject entity: title, aliases, body, resolved links and [live values](../wiki/live-values.md), the structured panel and backlinks. A subject with no article gives a virtual page. |
| `article.backlinks` | The articles whose bodies link to an article or entity. |
| `article.list` | Every page, optionally by type: articles, and named entities without one. |
| `search` | Matching pages, ranked as in [search](../wiki/search.md). Also serves link autocomplete. |
| `links.resolve` | The type and name behind each uuid, for the editor. |
| `values.resolve`, `values.catalog` | Live values' paths and text; every entity with live values, for autocomplete. |
| `entity.get` | The entities as stored. |
| `timeline.info` | The span, calendars, display calendars, cursors, strands and the events' extent. |
| `timeline.window` | Per strand: items, sub-columns, clusters and counts for a window of instants; and the snap targets. |
| `calendar.ticks` | Labelled axis ticks for a calendar over a window. |
| `calendar.compiled` | A calendar's compiled tables and clock, for the pure leaf modules in the UI. |
| `calendar.preview` | A draft calendar compiled without storing it, or the problems that stop it. |
| `astronomy.info` | Every system and body: given values, derived values in SI units, satellites, depth and warnings. |
| `astronomy.positions` | Each body's position in a system's frame at an instant, with its orbit as a path. |
| `astronomy.distance` | Two bodies' distance at an instant, its least and greatest over a span, and their synodic period. |
| `astronomy.sky` | The bodies seen from a body or a place on it. Belts aren't in the sky. |
| `astronomy.eclipses` | [Eclipses, transits and occultations](../astronomy/sky-and-eclipses.md) seen from a body between two instants. |

## Timeline layout

- **Layout in instants lives in the engine.** Sub-columns for overlapping spans and clusters for dense periods depend only on instants and on `resolution`: the fewest seconds between two markers that the UI can draw apart at its zoom. The UI turns instants into pixels.
- **Clustering.** Markers closer than `resolution` are grouped. A group of at least `minClusterSize` events (default 2) becomes one cluster, identified by the span it covers, so it needs no id. Clicking a cluster adds its span to the strand's `expanded` ranges, which the UI keeps as presentation state and sends with the query. Inside an expanded range, nothing is clustered.
- **Filters** are evaluated in the engine, with the place hierarchy and the participants that relationships lend to their bounding events.

## Subscriptions

The UI subscribes to a query with its arguments. The engine runs it at once, then again after every commit, and pushes the result only if it changed. Changing a subscription's arguments (scrolling the window, say) is a `resubscribe` with the new arguments, which keeps the subscription id.

Re-running every live subscription after each commit is deliberate; see [performance](../requirements/performance.md) for when that changes.
