# Encoding

## Entity files

- UTF-8, with no byte-order mark.
- LF line endings, and one LF at the end of the file.
- A single JSON object, as defined by RFC 8259. Duplicate keys are invalid.

## Canonical form

Writers MUST write every entity file in canonical form, so that the same data always produces the same bytes and diffs stay small. Readers MUST accept any valid JSON, canonical or not; a non-canonical file is rewritten in canonical form the next time it is saved.

- **Indentation:** one tab per level. Each key–value pair and each array element is on its own line. An empty array is `[]` and an empty object is `{}`.
- **Separators:** `": "` between a key and its value, with no space before a comma.
- **Key order:** the header first (`uuid`, `type`, `version`), then every other field in the order of its schema's `properties`. Nested objects follow the order of their own schema. The keys of a free map (such as recurrence `overrides`) are in ascending order: numeric keys numerically, others by code point.
- **Strings:** only `"`, `\` and control characters are escaped. Other characters, including non-ASCII ones, are written as-is.
- **Numbers:** integers only, in plain decimal, with no exponent, fraction or leading `+`.
- **UUIDs:** lowercase. The schema accepts only lowercase UUIDs, so an uppercase one makes the file fail its schema.
- **Optional fields:** an optional field with no value is omitted, not written as `null`. `null` is written only where the schema allows it and it carries meaning (such as `cursors.inspection`). An optional array with no elements is omitted.
- **Order inside arrays:** order is meaningful and is kept as the user left it, except where a schema or this document fixes it. Warning `subjects` are in ascending order.

`JSON.stringify(value, null, "\t")` followed by `"\n"`, applied to an object built in canonical key order, produces canonical form.
