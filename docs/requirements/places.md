# Place hierarchy

- **Multiple parents.** A place can be inside any number of other places.
- **No loops.** Adding a containment link runs a cycle check, as for bindings, and is rejected if it would create a loop.
- **Filtering** for a place includes every place within it, at any depth.
- **Fixed for now, time-aware later.** Each parent entry in a place's file is an object rather than a bare UUID, so a time span can be added to it later. A time-aware hierarchy would then be evaluated at the cursor, like relationships in the family tree.

A map viewport linking places to physical spaces is a far-future goal.

## Built so far

Places load, a place's wiki panel lists its parents and children, and place filters and panels include descendants. Nothing creates or edits places.
