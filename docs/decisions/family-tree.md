# Decisions: family tree

## Family tree design

*Dec 11, 2026 · [family tree](../requirements/family-tree.md), [relationships](../requirements/relationships.md#at-a-date)*

- **Question.** How is the family tree laid out, how do relationships that only maybe hold draw, which relationships does it show, and what happens to people outside their lifetime?
- **Decision.**
  - **Layout.** A generational chart rooted at one person: ancestors above, descendants below, spouses beside each other, joined by a union.
  - **Maybe.** Yes is solid, maybe is dashed and faded in the same place, no isn't drawn. Layout uses yes and maybe together, so nothing moves as the cursor crosses an uncertain span.
  - **Scope.** Only `parent` and `married` shape the tree. Dating, betrothed and general relationships stay in the wiki panel. The default depth is 3 generations up and 2 down, expandable per person.
  - **Lifetimes.** Unborn and dead people stay, greyed and labelled. A marriage ended by death shows as widowed.
  - **Query.** `familyTree.at` takes a day, a root and depth options, and returns people, unions and parent links with their holds state. The engine decides generations and order; the UI draws.
- **Why.** Parentage is pairwise and marriages can have several spouses, which a generational chart with unions shows and a pedigree or a descendant list can't. A free graph has no reading order. Keeping maybe edges in place and people on screen keeps the tree still while the cursor is scrubbed, and the dashes carry the uncertainty without implying probabilities the data doesn't hold. Limiting kinds keeps the chart readable.
