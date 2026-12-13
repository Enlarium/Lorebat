# Family tree

A viewport showing [relationships](./relationships.md) as they stand at the active cursor's date, rooted at one person, and linking to the timeline and wiki viewports. A draft is built ([decision](../decisions/family-tree.md#family-tree-design)).

## What it shows

- **The day** is the active cursor's: the inspection cursor if there is one, otherwise the current day ([cursors](./cursors.md)). Moving a cursor re-runs the query.
- **One evaluator.** Whether a relationship holds is the `relationships.at` evaluation (yes, no or maybe, with its effective end and why), shared with the [wiki panels](./wiki.md#structured-panels-at-the-cursor). The tree adds no rule of its own.
- **Only family structure.** `parent` and `married` relationships shape the tree. Dating, betrothed and general relationships are not drawn; they stay in the wiki panel.
- **People only.** Other participants of a relationship (organizations, generic articles) are skipped.

## Structure

- **Generational chart.** One row per generation: the root is generation 0, ancestors above, descendants below. Each parent link moves one row. Spouses sit in the root's row beside the person who reached them.
- **Unions.** A union is one `married` relationship and its spouses (two or more are allowed). Children hang from the union when their parent relationships join two spouses of it. Otherwise each parent link is drawn on its own from the parent, labelled biological, adoptive or other. [Parentage is pairwise](./relationships.md#kinds), so biological and adoptive parents sit side by side.
- **Siblings** are the other children of the root's parents, shown at no extra depth. In-laws appear only through unions.
- **Reached twice.** A person reachable by two paths at different depths (cousins who marry) is placed once, at the first depth found, and the other path draws a long edge.
- **Order.** Siblings by the start of their birth, unknown births last; a spouse is next to the person who reached them.

## How an edge draws

| Holds at the day | Drawn |
| --- | --- |
| Yes | Solid. |
| Maybe | Dashed and faded, in the same place as a yes. A tooltip gives the cause ("wedding date uncertain"). |
| Ended | Hidden by default; thin when "Show ended" is on. A marriage ended by death is marked widowed, one ended by an event, ended, as reported by the engine. |
| No (not yet started, or no start bound) | Not drawn. A relationship with no start bound stays in the unknowns list. |

- **Layout uses yes and maybe together**, so a person or union doesn't jump as the cursor crosses an uncertain span.
- **A person with no drawn edge** is still shown if another visible edge reaches them.

## People at the day

Everyone reached stays in the tree, so it holds still while the cursor moves.

| State | Shown |
| --- | --- |
| Alive | Normal, with age or age range ([age](../format/calendars/age.md)). |
| Unborn | Greyed, "not yet born". |
| Dead | Greyed, "dead". |
| Maybe (birth or death span overlaps the day) | Dashed outline. |

## Depth

- **Defaults:** 3 generations up, 2 down.
- **Expanding.** A person with relatives beyond the depth shows a "+N" chip; clicking it expands that person. Expansions are presentation state sent with the query, as `expanded` ranges are in `timeline.window`.

## Query

`familyTree.at` is a pure function of the project at a revision. It is subscribed like any [query](../app/queries.md) and re-runs after each commit.

```
args:   { day, root, up?, down?, expanded?: uuid[], showEnded?: bool }
result: {
  root,
  people:      { id, name, life: "alive" | "unborn" | "dead" | "maybe",
                 age?, generation, hidden: { up, down } }[],
  unions:      { id, relationship, spouses: uuid[],
                 holds: "yes" | "maybe" | "ended",
                 ended?: { by: "event" | "death", event? } }[],
  parentLinks: { id, relationship, parent, child,
                 nature: "biological" | "adoptive" | "other",
                 holds: "yes" | "maybe" | "ended", union? }[]
}
```

- **Layout in generations and order is the engine's**, since it depends only on the graph and instants. The UI maps generations to rows and order to columns, and places pixels.
- **Small results.** The depth bounds the size, so there is no clustering.

## Interaction

- **Re-root.** Clicking a person roots the tree at them, as a browser history step. The route is `#/f…`.
- **Links.** "Open in wiki" opens the person's page; "Show on timeline" opens a strand filtered to them. A person's wiki page opens the tree rooted at them ([wiki](./wiki.md#viewport-links)).
- **Not saved.** The root, expansions and "Show ended" are presentation state, not in `view.json`.
- **Left column.** Inspectors only, such as the selected person's relationships. There is no editor; [editing](./open-discussions.md) is a separate discussion.

## Not covered

- Editing relationships from the tree.
- Drawing dating, betrothed and general relationships (a "show other kinds" toggle may follow 1.0.0).
- Printing and export.
- The layout algorithm, left to the build (layered, minimizing crossings).

## Draft status

What the first build does and leaves out:

- **Built:** `familyTree.at` (engine, `queries/family-tree.ts`), the shared evaluator (`model/relationships.ts`), and a `#/f/<person>` viewport that draws generations as rows, unions as brackets, maybe and ended edges, life states, "+N" expansion, "Show ended" and re-rooting.
- **Structure ignores the day.** Everyone reachable stays in the result whatever the day, so the tree holds still; only the holds states change. A person reached only through an edge that doesn't hold stays, unconnected.
- **Unknown times.** A relationship whose start bound is missing, or whose start event has an unknown time, never holds. An end event with an unknown time is ignored.
- **Editing.** In Edit Mode the Person inspector has "Add person" and "Add relationship" (married, dating, betrothed, parent of or child of someone chosen from a list or created on the spot), using `person.create` and `relationship.create`. A new relationship's start is a new event of unknown time, or the child's birth for a biological parent. Setting bounds (`relationship.setBound`) and editing or deleting relationships are not built.
- **Not yet:** ages, "Show on timeline", the wiki's link to the tree, and the "unknowns" list. Ordering is by birth within a generation, not by parents' position, so edges can cross.
