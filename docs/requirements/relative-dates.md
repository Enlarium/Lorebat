# Relative dates

Time points show an absolute value and a value relative to the reference cursor. Only the absolute value is built.

## Display

- **Relative:** a calendar-based difference such as "3y 2m 5d ago". Any point after the reference cursor displays as **Future**, even if its absolute value is known.
- **Bounded** points show their range in both columns.

## Arithmetic

Normative, part of the [project format](../format/README.md). It uses the shift operations of [time differences](./time-differences.md).

**Relative difference.** From an earlier day *a* to a later day *b*:

1. *y* is the largest count with `shift(y, year)(a)` ≤ *b*. Let *a*₁ = `shift(y, year)(a)`.
2. *m* is the largest count with `shift(m, month)(a₁)` ≤ *b*. Let *a*₂ = `shift(m, month)(a₁)`.
3. *d* = *b* − *a*₂.

The display is “*y*y *m*m *d*d ago”, leaving out zero parts, or “today” when all three are 0. Week units are never used.

**Against the reference cursor:**

| Point | Relative display |
| --- | --- |
| Exact, before or on the reference day | The difference, “ago” |
| Exact, after it | **Future**, even when the date is known |
| Bounded | Its low and high ends, each shown as above, as a range |
| Indeterminate | **Past** or **Future** |

The abbreviations and words are UI strings, which a client MAY localise. The numbers are normative.


## Golden vectors

| Input | Result | Days |
| --- | --- | --- |
| Relative, 2024 Jan 31 to 2024 Mar 1 | 1m 1d |  |
| Relative, 2020 Feb 29 to 2026 Dec 7 | 6y 9m 9d |  |

## Query

`point.display` takes a point, the reference instant and the calendar the view shows, and returns the absolute and relative strings, with an age or age range where it applies.
