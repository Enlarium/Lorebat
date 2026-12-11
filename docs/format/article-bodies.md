# Article bodies

`articles/<uuid>.md` is UTF-8 with no byte-order mark, LF line endings and one LF at the end of the file. A body that breaks these rules is fatal, as an entity file would be. An empty body is written as no file: a writer deletes the `.md` file when the body becomes empty, and never writes an empty one.

## Markdown dialect

Bodies are [GitHub Flavored Markdown](https://github.github.com/gfm/): CommonMark with tables, strikethrough, task lists and extended autolinks.

- **No raw HTML.** HTML blocks and inline HTML are shown as literal text. They are never interpreted.
- **Images** MAY point to absolute `http:` or `https:` URLs. A client MAY decline to load them. The project folder holds no image files.

## Entity links

An entity link points to an entity by uuid, so renaming the entity never breaks it:

```
[[<uuid>]]
[[<uuid>|<label>]]
[[<uuid>#<field>]]
```

- `<uuid>` is a lowercase UUID in canonical form, as in [`uuid.schema.json`](../../schemas/common/uuid.schema.json).
- `<label>` is everything from the first `|` up to the next `]]`. It MUST NOT be empty or contain a line ending. A further `|` is part of the label. The label is plain text: Markdown inside it is not interpreted.
- With no label, a client shows the entity's current display name: its `name`, or for an article its subject's `name` or its own `title`. With a label, it shows the label.
- An entity link is recognised as an inline element before other inline parsing, except inside code spans, code blocks and autolinks, where `[[` is literal text. `\[[` is a literal `[[`.
- `[[<uuid>#<field>]]` is a **live value**: a client shows the value of that field of the entity in place of a link. `<field>` is ASCII letters, optionally followed by `.` and a whole number from 1 to 9999 (`day`, `weekday.2`). It takes no label. Values are computed, never stored, so clients need not agree on how one is written. A field the client doesn't know, or a value it can't compute, is shown as missing and raises no warning. The fields Lorebat shows are listed in the [live values](../wiki/live-values.md) document. A live value counts as a link to its entity.
- A `[[…]]` whose content does not match any form above is literal text.
- An entity link MAY point to an entity of any type. A link whose uuid names no entity is still a link. It is shown as missing, and it raises no warning (see [Checks](../requirements/checks.md#referencebroken)).

Entity links are not stored anywhere else. A client that needs them, for backlinks say, parses the bodies.
