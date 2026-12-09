// The Body editor's controls: quantity, share and number inputs whose placeholders show what the
// body's draft gives when the field is left empty (docs/design/astronomy.md#display).
import type { BodyDerived, QuantityUnit, Uuid } from "@lorebat/protocol";
import { h } from "../dom.js";
import { select, textInput } from "../form.js";
import { convertFraction, convertText, fractionToText, parseFraction, parseQuantity, siToText, unitsOf, UNITS, type Dimension, type FractionText, type QuantityText } from "./quantity.js";

/** Reads the live derived values (of the draft when it parses, else of the stored body). */
export type Placeholder = (d: BodyDerived) => number | null;

export class FieldKit {
	private readonly refreshers: ((d: BodyDerived) => void)[] = [];

	constructor(
		readonly uuid: Uuid,
		readonly dayLengthMs: number,
		/** Re-validates the draft and refreshes the preview. */
		readonly changed: () => void,
	) {}

	/** Fills every placeholder from derived values. */
	refresh(d: BodyDerived): void {
		for (const r of this.refreshers) r(d);
	}

	/** A quantity: its text and a unit select; switching the unit converts what is typed. */
	qty(t: QuantityText, dim: Dimension, label: string, placeholder?: Placeholder): Node[] {
		let last: BodyDerived | null = null;
		const input = textInput(t.text, (v) => {
			t.text = v;
			input.classList.toggle("invalid", !parseQuantity(t, label).ok);
			this.changed();
		}, { class: "as-num", "aria-label": label });
		if (placeholder) {
			this.refreshers.push((d) => {
				last = d;
				input.placeholder = siToText(placeholder(d), t.unit, this.dayLengthMs);
			});
		}
		const units = unitsOf(dim).map((u) => [u, UNITS[u].label] as [QuantityUnit, string]);
		return [
			input,
			units.length > 1
				? select(units, t.unit, (u) => {
						t.text = convertText(t, u, this.dayLengthMs);
						t.unit = u;
						input.value = t.text;
						if (placeholder && last) input.placeholder = siToText(placeholder(last), u, this.dayLengthMs);
						this.changed();
					}, { "aria-label": `${label} unit` })
				: h("span", { class: "hint" }, UNITS[t.unit].label),
		];
	}

	/** A share: typed as a fraction or in percent, stored as a fraction. */
	frac(t: FractionText, label: string, placeholder?: Placeholder): Node[] {
		let last: BodyDerived | null = null;
		const input = textInput(t.text, (v) => {
			t.text = v;
			input.classList.toggle("invalid", !parseFraction(t, label).ok);
			this.changed();
		}, { class: "as-num", "aria-label": label });
		if (placeholder) {
			this.refreshers.push((d) => {
				last = d;
				input.placeholder = fractionToText(placeholder(d), t.unit);
			});
		}
		return [
			input,
			select([["percent", "%"], ["fraction", "fraction"]] as const, t.unit, (u) => {
				t.text = convertFraction(t, u);
				t.unit = u;
				input.value = t.text;
				if (placeholder && last) input.placeholder = fractionToText(placeholder(last), u);
				this.changed();
			}, { "aria-label": `${label} as` }),
		];
	}

	/** A plain number, with a unit or hint after it. */
	num(get: () => string, set: (v: string) => void, label: string, unit?: string, placeholder?: Placeholder, digits = 6): Node[] {
		const input = textInput(get(), (v) => {
			set(v);
			this.changed();
		}, { class: "as-num", "aria-label": label });
		if (placeholder) {
			this.refreshers.push((d) => {
				const v = placeholder(d);
				input.placeholder = v === null ? "" : String(Number(v.toPrecision(digits)));
			});
		}
		return [input, unit ? h("span", { class: "hint" }, unit) : null].filter((x): x is HTMLElement => x !== null);
	}

	/** A choice among a few options, as radio buttons. */
	radio<T extends string>(name: string, value: T, options: [T, string][], onPick: (v: T) => void): HTMLElement {
		return h(
			"span",
			{ class: "as-radio", role: "radiogroup" },
			options.map(([v, label]) => h("label", null, h("input", { type: "radio", name: `${name}-${this.uuid}`, checked: v === value, onchange: () => onPick(v) }), label)),
		);
	}
}
