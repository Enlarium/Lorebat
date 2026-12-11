# Versioning

- The schemas in `schemas/` are versioned as one unit. Each release of the schemas has a semantic version (`major.minor.patch`), and the format before 1.0.0 is `0.0.x`. The current version is **0.0.10**. It adds [live values](./article-bodies.md#entity-links) to article bodies and an optional `display.wiki` to `view.json`. Every 0.0.9 file is a valid 0.0.10 file, so its migration is the identity. Files older than 0.0.9 aren't read. The reasons behind earlier changes are in the [decision log](../decisions/README.md).
- Each entity file's header `version` is the schema version it was written against. One project MAY hold files at different versions while it is being upgraded.
- A reader MUST refuse to open a project that contains a file whose version is newer than the newest version it supports. It MUST NOT open such a project read-only, guess at it, or drop what it doesn't understand.
- A reader MUST migrate every file older than its newest supported version before using it. A writer MUST write every file at the newest version it supports.
- Until 1.0.0 the shape MAY change between versions without migrations. From 1.0.0, every version change MUST come with a migration from the previous version.

## Schema identifiers

- Until 1.0.0 the schemas use relative `$id`s, resolved against the `schemas/` folder.
- From 1.0.0, every schema's `$id` is the absolute URI `https://<base>/schemas/<major>.<minor>.<patch>/<path>`, where `<path>` is the file's path inside `schemas/` (such as `entities/event.schema.json`). The base is chosen at the 1.0.0 release.
- A released version's schema files never change. A fix is a new version, published under its own directory.
- Readers MUST bundle the schemas for every version they support, and MUST NOT fetch schemas over the network to validate a project.
