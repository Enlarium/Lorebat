// An instant in a toolbar, entered as it is shown: a date of a calendar, as a button opening a
// date input, or without one a text field on the counter.
import { formatSiCounter, parseCounter, type CalendarView } from "@lorebat/engine/calendar";
import { clear, h } from "./dom.js";
import { DateReadout } from "./date-readout.js";
import { TimePointInput } from "./timeline/time-point-input.js";

export class DateButton {
	private readonly input: HTMLInputElement;
	private readonly readout = new DateReadout("as-date");
	private readonly pop = h("div", { id: `goto-${Math.random().toString(36).slice(2)}`, class: "as-help as-goto", popover: "auto", role: "dialog", "aria-label": "Go to a date" });
	private readonly button = h("button", { type: "button", class: "as-date-btn", popovertarget: this.pop.id, title: "Go to a date", hidden: true }, this.readout.element);
	/** What goes in the toolbar. */
	readonly nodes: Node[];
	private view: CalendarView | null = null;
	private t: number | null = null;

	constructor(label: string, onPick: (t: number) => void) {
		this.input = h("input", { type: "text", class: "as-day", "aria-label": label, title: "Time since t = 0 in SI seconds: 5000 s, 12.5 ks, 3.2 Ms, 1.1 Gs" });
		this.input.addEventListener("change", () => {
			const t = parseCounter(this.input.value);
			if (t !== null) onPick(t);
			else this.input.classList.add("invalid");
		});
		this.pop.addEventListener("toggle", (e) => {
			if ((e as ToggleEvent).newState !== "open") return;
			const t = Math.round(this.t ?? 0);
			const input = new TimePointInput(this.view, { state: "exact", t }, t, (p) => p.state === "exact" && onPick(p.t), { exactOnly: true });
			clear(this.pop, h("h4", null, "Go to"), input.element);
			// Placed by the button when shown, as anchor positioning isn't everywhere yet.
			const r = this.button.getBoundingClientRect();
			this.pop.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - this.pop.offsetWidth - 8))}px`;
			this.pop.style.top = `${Math.min(r.bottom + 4, window.innerHeight - this.pop.offsetHeight - 8)}px`;
		});
		this.nodes = [h("label", { class: "as-day-label" }, this.input), this.button, this.pop];
	}

	/** Shows `t` in `view`, or on the counter without one. */
	show(view: CalendarView | null, t: number | null, withTime = true): void {
		this.view = view;
		this.t = t;
		this.input.classList.remove("invalid");
		this.input.hidden = view !== null;
		this.button.hidden = view === null;
		if (document.activeElement !== this.input) this.input.value = t === null ? "" : formatSiCounter(t);
		if (view && t !== null) this.readout.showInstant(view, t, withTime);
		else {
			this.readout.reset();
			this.readout.showText("");
		}
	}
}
