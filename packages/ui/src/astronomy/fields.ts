// The Body editor's controls (docs/astronomy/view.md). Every field is drawn from its
// definition in draft.ts: its name opens its help, its input shows what is stored or, greyed, what
// the solver gives, and a solving group's fields carry a pin. Typing into a group's field pins it;
// the pin's title names what pinning releases. A field the pins already fix is read-only.
import type { BodyDerived, QuantityUnit, Uuid } from "@lorebat/protocol";
import { h } from "../dom.js";
import { field, select, textInput } from "../ui/form.js";
import { pinIcon } from "../icons.js";
import { blockedBy, FIELDS, pinField, releasedBy, stateOf, unpinField, type Draft, type FieldDef, type FieldText } from "./draft.js";
import { helpLabel } from "./field-help.js";
import { convertFraction, convertText, fractionToText, parseDecimalField, parseFraction, parseQuantity, siToText, unitsOf, UNITS, type FractionText, type QuantityText } from "./quantity.js";

export class FieldKit {
	private readonly refreshers: ((d: BodyDerived) => void)[] = [];
	/** Redraws each control's pin state and text, after pins change. */
	private readonly painters: (() => void)[] = [];
	private last: BodyDerived | null = null;

	constructor(
		readonly uuid: Uuid,
		readonly draft: Draft,
		/** Re-validates the draft and refreshes the preview. */
		readonly changed: () => void,
		/** Redraws the editor, after a change of what is pinned. */
		readonly render: () => void,
	) {}

	/** Fills every placeholder from derived values. */
	refresh(d: BodyDerived): void {
		this.last = d;
		for (const r of this.refreshers) r(d);
	}

	/** Calls `f` with the solved values now and whenever they change. */
	onRefresh(f: (d: BodyDerived) => void): void {
		this.refreshers.push(f);
	}

	private repaint(): void {
		for (const p of this.painters) p();
	}

	/** The solved value of a field as text in its current unit. */
	private solvedText(def: FieldDef, t: FieldText, d: BodyDerived): string {
		const v = def.value ? (d.values[def.value]?.value ?? null) : null;
		if (def.path === "bulk.spectralType") return d.spectralType?.split(" ")[0] ?? "";
		switch (def.kind.kind) {
			case "qty":
				return siToText(v, (t as QuantityText).unit);
			case "frac":
				return fractionToText(v, (t as FractionText).unit);
			case "dec":
				return v === null ? "" : String(Number(v.toPrecision(6)));
			case "text":
				return "";
		}
	}

	/** A field's row: its help label, its input and, in a group, its pin. */
	row(path: string, label?: string): HTMLElement {
		const def = FIELDS[path]!;
		return field(helpLabel(path, label), ...this.control(def));
	}

	private control(def: FieldDef): Node[] {
		const d = this.draft;
		const t = d.text[def.path]!;
		const state = () => stateOf(d, def.path);
		const textOf = () => (typeof t === "string" ? t : t.text);
		const setText = (v: string) => {
			if (typeof t === "string") d.text[def.path] = v;
			else t.text = v;
		};
		const valid = () => {
			const k = def.kind;
			if (k.kind === "qty") return parseQuantity(t as QuantityText, def.label).ok;
			if (k.kind === "frac") return parseFraction(t as FractionText, def.label).ok;
			if (k.kind === "dec") return parseDecimalField(d.text[def.path] as string, def.label, k.min, k.max, k.maxExclusive).ok;
			return true;
		};
		const input = textInput(textOf(), (v) => {
			setText(v);
			input.classList.toggle("invalid", !valid());
			// Typing pins; released fields go back to showing what is solved.
			if (def.group && state() !== "pinned" && v.trim() !== "") {
				pinField(d, def.path);
				this.repaint();
			}
			this.changed();
		}, { class: `as-num${def.kind.kind === "text" ? " as-text" : ""}`, "aria-label": def.label });
		let pinBtn: HTMLButtonElement | null = null;
		const paint = () => {
			const s = state();
			if (input.value !== textOf()) input.value = textOf();
			input.classList.toggle("as-pinned", s === "pinned");
			input.classList.toggle("as-default", s === "default");
			input.classList.toggle("as-derived", def.group !== undefined && s === null);
			if (!pinBtn) return;
			const named = (paths: string[]) => paths.map((p) => FIELDS[p]?.label.toLowerCase() ?? p).join(" and ");
			const blockers = blockedBy(d, def.path);
			const fixed = blockers.length > 0 ? `Fixed by pinned ${named(blockers)}. Unpin to set this.` : "";
			input.readOnly = fixed !== "";
			input.classList.toggle("as-fixed", fixed !== "");
			input.title = fixed;
			pinBtn.disabled = fixed !== "";
			const releases = releasedBy(d, def.path);
			pinBtn.classList.toggle("on", s === "pinned");
			pinBtn.setAttribute("aria-pressed", s === "pinned" ? "true" : "false");
			pinBtn.setAttribute("aria-label", `${s === "pinned" ? "Unpin" : "Pin"} ${def.label.toLowerCase()}`);
			pinBtn.title = fixed ||
				(s === "pinned"
					? "Pinned: it holds still while other values change. Click to let it be solved."
					: s === "default"
						? `A default: it holds still until you pin something it conflicts with. Click to pin it.`
						: releases.length > 0
							? `Pin it; this releases ${named(releases)}.`
							: "Pin it, so it holds still while other values change.");
		};
		this.painters.push(paint);
		this.refreshers.push((dv) => {
			input.placeholder = this.solvedText(def, d.text[def.path]!, dv);
		});
		if (def.group) {
			pinBtn = h("button", {
				type: "button",
				class: "as-pin",
				onclick: () => {
					if (state() === "pinned") unpinField(d, def.path);
					else {
						if (textOf().trim() === "" && this.last) setText(this.solvedText(def, t, this.last));
						pinField(d, def.path);
					}
					this.repaint();
					this.changed();
				},
			}, pinIcon());
		}
		paint();
		const out: Node[] = [input];
		const k = def.kind;
		if (k.kind === "qty") {
			const q = t as QuantityText;
			const units = unitsOf(k.dim).map((u) => [u, UNITS[u].label] as [QuantityUnit, string]);
			out.push(
				units.length > 1
					? select(units, q.unit, (u) => {
							q.text = convertText(q, u);
							q.unit = u;
							input.value = q.text;
							if (this.last) input.placeholder = this.solvedText(def, q, this.last);
							this.changed();
						}, { "aria-label": `${def.label} unit` })
					: h("span", { class: "hint" }, UNITS[q.unit].label),
			);
		} else if (k.kind === "frac") {
			const f = t as FractionText;
			out.push(
				select([["percent", "%"], ["fraction", "fraction"]] as const, f.unit, (u) => {
					f.text = convertFraction(f, u);
					f.unit = u;
					input.value = f.text;
					if (this.last) input.placeholder = this.solvedText(def, f, this.last);
					this.changed();
				}, { "aria-label": `${def.label} as` }),
			);
		} else if (k.kind === "dec" && k.unit) out.push(h("span", { class: "hint" }, k.unit));
		if (pinBtn) out.push(pinBtn);
		return out;
	}
}
