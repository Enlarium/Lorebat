# Relationships

A relationship is a **state** that holds between two or more participants over a span: dating, betrothed, married, parent of. **Events** bound it, and are ordinary timeline events such as a wedding, divorce, birth, death or adoption. One event can bound many relationships: a wedding ends a betrothal and starts a marriage, and a birth starts one parent relationship per parent.

## Kinds

| Kind | Roles | Participants | Ends on death | Default start | Typical end |
| --- | --- | --- | --- | --- | --- |
| Dating | `partner` | 2 or more | Yes | New "Began dating" event | Breakup |
| Betrothed | `partner` | 2 or more | Yes | New "Betrothal" event | Wedding, broken engagement |
| Married | `spouse` | 2 or more | Yes | New "Wedding" event | Divorce, annulment |
| Parent | `parent`, `child` | Exactly one of each | No | The child's birth (biological), or a new "Adoption" event | Rare (disownment) |
| General | Free text | 2 or more | Set per relationship | New event | — |

- **Parentage is pairwise.** A child with two parents has two parent relationships, so biological and adoptive parents can sit side by side. A parent relationship's nature is biological, adoptive or other.
- **Creating** a relationship creates its start event with an unknown time and the kind's default category, as a new person gets a birth event. A biological parent relationship uses the child's existing birth event instead.
- A person can have any number of relationships; there is no "already exists" check. Social rules, such as overlapping marriages, are left to the user rather than enforced by the program.

## Bounds

- A relationship's **start** and **end** each name an event and which of its points (start or end) is the edge. By default a relationship starts at its start event's end (married once the wedding is over) and ends at its end event's start.
- **Why bounds point at events.** The date lives only in the event, so moving a wedding moves the marriage, and one event can bound several relationships. Naming the event's start or end matters because events are spans: a marriage ends when a months-long divorce is final, not when it is filed. The full reasoning is under [Bound](../format/data-model/world.md#bound) in the data model.
- **Unknown start:** a relationship with no start bound is not placed in time and appears in the unknowns list.
- **No end bound** means the relationship is ongoing, unless a death ends it.
- **Death ends a relationship implicitly** if its kind ends on death. Its effective end is the earliest of its end bound and its participants' deaths. The engine reports which one applied, so a marriage can show "widowed" rather than "divorced".
- **Sequences** such as dating → betrothed → married need no extra link; the shared event (proposal, wedding) is the hand-off.
- **Deleting an event** that bounds relationships clears those bounds after confirmation, listing the relationships affected, just as deleting a birth sets it to unknown.
- **Links** are stored only on the relationship. The engine derives each event's relationships on load. A relationship's participants count as participants of its bounding events for filters and lifetime checks, without being copied into the events.

## At a date

Whether a relationship holds on a given day is **yes**, **no** or **maybe**, using the ordering of time points: no before the start, no from the effective end onward, maybe where either bound's span overlaps the day. The family tree shows relationships as they stand at the active cursor; [how it draws maybe relationships](./family-tree.md#how-an-edge-draws) is in its spec.

## Commands and queries

- `relationship.create` and `relationship.setBound`.
- `relationships.at` takes a day, and optionally people, and returns each relationship's yes, no or maybe, with its effective end and why (end event or death).
- Deleting an event that bounds relationships already asks (`clearBounds`) and clears the bounds.
