# Warnings and the unknowns list

Warnings are entities with UUIDs, stored like everything else. They are either dismissable or undismissable, and all active warnings stay in the warnings list whether dismissed or not.

- **Dismissable:** removed from view on screen, but still listed as active.
- **Undismissable:** cannot be removed from view.
- **Re-evaluation.** When the conditions behind a warning change, it is re-evaluated and returns according to the new circumstances, even if it was dismissed.
- **Maybe** results raise warnings only when a binding is involved.

The unknowns list holds every event with an unknown start or end, including the default unknown births of new and stub people, and every relationship with no start bound. The warnings list and the unknowns list sit together, and both can be filtered and searched.

## Enforcement levels

Every check is a rule with an enforcement level kept separate from the check itself, so a rule can be tightened later without rewriting it.

| Level | Effect |
| --- | --- |
| Dismissable warning | Shown until dismissed; stays in the active list |
| Undismissable warning | Always shown; stays in the active list |
| Block | The change is refused, with an explanation |

Block is built into the infrastructure but not yet assigned to any rule. Undismissable warnings will likely become blocks after the first release, trading flexibility for guaranteed consistency.

The built-in checks, their levels and their exact conditions are in [Checks](./checks.md). A participant whose lifetime only *might* exclude an event raises no warning, since maybe results only warn through bindings.

## Queries and commands

- `warnings.list` returns active warnings with rule, level, subjects and dismissal; `unknowns.list` the events and relationships with unknown times. Both take a filter and search text.
- Dismissing a warning is view state and doesn't enter history.
- Loading a project runs every check and returns the warnings raised.

## Open

- Whether any warning becomes a block at or after 1.0.0.
- Per-project warning levels.
