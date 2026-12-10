/**
 * A date that changes quickly (while playing, scrolling or stepping) but keeps one width, so what
 * sits beside it doesn't jitter. Digits are tabular, and hidden copies of the shown date with every
 * month name of the calendar sit in the same grid cell, so the readout is as wide as the widest
 * month makes it. The copies depend only on the year's digit count, the era and whether the time is
 * shown, so they are rebuilt when one of those changes, not on every update.
 */
import { formatCounter, formatInstant, type CalendarView } from "@lorebat/engine/calendar";
import { clear, h } from "./dom.js";

const zeros = (s: string) => s.replace(/\d/g, "0");

export class DateReadout {
	readonly element: HTMLElement;
	private readonly text = h("span");
	private readonly ghosts = h("span", { class: "readout-ghosts", "aria-hidden": "true" });
	private months: readonly { name: string }[] | null = null;
	private key = "";
	/** The most day digits seen in this calendar, so the copies are never narrower than a shown day. */
	private dayDigits = 2;

	constructor(className: string) {
		this.element = h("span", { class: `readout ${className}` }, this.text, this.ghosts);
	}

	/** Shows an instant as a date of `view` (with its time unless `withTime` is false), or on the counter without one. */
	showInstant(view: CalendarView | null, t: number, withTime = true): void {
		if (!view) return this.showText(formatCounter(t, withTime));
		const d = formatInstant(view, t, withTime);
		this.text.textContent = d.text;
		if (!d.date) return;
		if (this.months !== view.names.months) {
			this.months = view.names.months;
			this.dayDigits = 2;
			this.key = "";
		}
		this.dayDigits = Math.max(this.dayDigits, String(d.date.day).length);
		const year = zeros(d.date.yearText);
		const tail = `${"0".repeat(this.dayDigits)}${withTime ? " 00:00" : ""}`;
		const key = `${year}|${tail}`;
		if (key === this.key) return;
		this.key = key;
		clear(this.ghosts);
		for (const m of view.names.months) this.ghosts.append(h("span", null, `${year} ${m.name} ${tail}`));
	}

	/** Shows plain text (a counter value, or nothing), keeping the width the last dates gave. */
	showText(text: string): void {
		this.text.textContent = text;
	}

	/** Forgets the calendar's widths, for when the readout should shrink to fit its text again. */
	reset(): void {
		this.months = null;
		this.key = "";
		clear(this.ghosts);
	}
}
