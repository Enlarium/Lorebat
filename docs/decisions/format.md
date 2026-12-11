# Decisions: format

## Category and tag registries

*Dec 7, 2026 · [data model](../format/data-model/README.md)*

- **Question.** Should categories and tags have a registry entity, or stay derived from events?
- **Decision.** No registry in the MVP. The category and tag lists are derived from the events that use them, and a name that no event uses disappears.
- **Why.** A registry only adds colour and order, which the MVP doesn't need. Derived lists can't drift from the data, and leaving the registry out keeps the closed format smaller.
- **Later.** If colours or ordering are wanted, a later version adds one root entity, `taxonomy.json`, holding per-category and per-tag display data keyed by name. Events keep storing names, so no migration of events is needed.

## Approximate-entry metadata

*Dec 7, 2026 · [data model](../format/data-model/time.md#timepoint)*

- **Question.** Should a bounded point remember that it was entered as "midpoint ± radius"?
- **Decision.** No. Bounded points stay `{ start, end }`.
- **Why.** The range is what every comparison, binding and display uses. A stored entry form would be a second source of truth that drifts when either endpoint is edited.
- **Consequence.** When a span is symmetric in one calendar unit, the editor MAY show it as "midpoint ± radius" again, computed with the pure calendar module. Otherwise it shows the range. Re-editing an asymmetric span starts from its endpoints.

## Absolute schema `$id`s

*Dec 7, 2026 · [specification](../format/versioning.md#schema-identifiers)*

- **Question.** The schemas use relative `$id`s. How should other clients resolve them once the format is published?
- **Decision.** Fix the form now and choose the host at 1.0.0. From 1.0.0 every `$id` is `https://<base>/schemas/<major>.<minor>.<patch>/<path>`, and each released directory is immutable. Until then, `$id`s stay relative. Readers bundle the schemas and never fetch them to validate.
- **Why.** There is no public home yet, and pre-1.0 versions can change without migrations. Versioned, immutable paths let a client validate old files exactly. Bundling keeps a local-first tool working offline.

## A format marker

*Dec 7, 2026 · [specification](../format/project-layout.md#identity), [`project.schema.json`](../../schemas/entities/project.schema.json)*

- **Question.** Should `project.json` carry an explicit format name?
- **Decision.** Yes. `project.json` has a required `"format": "lorebat"` right after its header. A reader checks it before reading anything else. A folder without it is "not a Lorebat project", which is distinct from an invalid project.
- **Why.** `project.json` is a common file name (old .NET Core projects used it), so the file name alone can misidentify a folder. A marker lets a client tell "not ours" from "ours but broken", and the second case must never be written to.

## Lowercase UUIDs

*Dec 7, 2026 · [specification](../format/encoding.md#canonical-form), [`uuid.schema.json`](../../schemas/common/uuid.schema.json)*

- **Question.** Canonical form writes UUIDs in lowercase, but the schema accepted uppercase. Must readers treat `ABC…` and `abc…` as the same entity?
- **Decision.** No. The schema accepts only lowercase UUIDs, so an uppercase one makes its file fail validation, which is fatal.
- **Why.** Accepting both would mean case-folding every reference, file-name match and warning subject, and one forgotten comparison becomes a broken link. Pre-1.0, tightening costs nothing.

## Check conditions

*Dec 7, 2026 · [Checks](../requirements/checks.md)*

- **Question.** The check conditions lived in the Timeline spec, in prose. How do two clients agree on when a warning exists?
- **Decision.** [Checks](../requirements/checks.md) is a new normative part of the format. It defines the warning lifecycle, three-valued comparison over time points, and the exact condition and subjects of every rule. The Timeline spec now points to it.
- **Clarifications made while writing it:**
  - A binding names one **inner value** of each point, a single instant or sentinel. Maybe results in bindings therefore come only from sentinels. Spans are compared as whole points only through relationship Bounds and lifetimes.
  - A **reversed binding range** fires `binding.rangeViolated`, since no dependent can satisfy it.
  - **Two `move` bindings** on one dependent point fire `binding.invalidated` on each.
  - Lent participants are not double-counted: an event that starts a relationship is checked by `relationship.participantNotAlive`, not also by `participant.outsideLifetime`.
  - The **child in a `parent` relationship** must be a person; the parent may be any participant type, such as a deity's article.
  - **Recurrence materialization** is a two-way link (override `event` ↔ event `recurrence`), checked by `reference.broken`.
  - **Calendar computability** is spelled out in the fatal list: missing calendars, negative month lengths, empty years, and an `epochWeekday` out of range.
- **New rules**, where no existing rule fit:
  - `person.deathBeforeBirth` (undismissable): a person whose death ends before their birth starts. `participant.outsideLifetime` excludes a person's own birth and death, so nothing else caught it.
  - `filter.cycle` (undismissable): saved filters that refer to each other in a loop would never finish evaluating.
  - `recurrence.invalid` (undismissable): a recurrence that can't be expanded (start out of range, an unusable time difference after a calendar edit). `recurrence.overrideOrphaned` assumes the rule itself expands.

## Article titles

*Dec 7, 2026 · [data model](../format/data-model/world.md#article), [`article.schema.json`](../../schemas/entities/article.schema.json)*

- **Question.** An article's `title` overrode its subject's `name`, while `name` was also called the source of truth for the title. Which wins?
- **Decision.** The name. An article with a subject has no `title` or `aliases`. A generic article requires a `title` and may have `aliases`, so generic entities are found by search like named ones.
- **Why.** Two names for one thing drift apart, and every link, search result and participant list would have to choose between them.

## License

*Dec 11, 2026 · [LICENSE](../../LICENSE.md)*

- **Question.** What license covers the code, and do the format docs and schemas get the same one?
- **Decision.** Apache 2.0 for everything: code, JSON schemas and documentation.
- **Why.** One license is the simplest to state and follow. It includes a patent grant, and it lets other clients copy and use the schemas as long as they keep the notice.

## App version and format version

*Dec 11, 2026 · [versioning](../format/versioning.md)*

- **Question.** Does the app share the format's version number?
- **Decision.** No. The app has its own version, starting at 0.1.0. The format keeps its own (currently 0.0.10).
- **Why.** The app can ship fixes and features without implying that project files changed.

## No compatibility promise in 0.1.0

*Dec 11, 2026 · [versioning](../format/versioning.md)*

- **Question.** Will later releases open projects made with 0.1.0?
- **Decision.** No promise. The release notes say so and advise keeping project folders in git.
- **Why.** Before 1.0.0 the format may change without migrations, and 0.1.0 is a preview.
