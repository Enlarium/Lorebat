# Field help

Every field name in the Body editor and the Body viewer is a button. Clicking it opens a popover card:

- the field's name and symbol, and a short description;
- its provenance: direct, derived, estimated by a model, or optional;
- the formula, LaTeX from the spec rendered to MathML by [Temml](https://temml.org), with a legend for its symbols;
- a link to a source: the paper behind a model, by DOI, or a Wikipedia page for a textbook relation.

The cards come from `kernels/orbits/catalog.ts`: `VALUE_CATALOG` for every derived value, `FIELD_CATALOG` for every stored field, and `helpFor(id)`, shared by the UI and the wiki panel. A test renders every formula through Temml and checks that every editor field has a card.
