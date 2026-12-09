// The Timeline editor: the timeline's span, its exact days
// (docs/format/calendars.md#timeline-and-calendars). Dates are entered in the calendar the
// timeline shows; Apply sends one timeline.setSpan, which asks before making dates outside it
// indeterminate.
import type { EngineClient } from "@lorebat/client";
import type { TimelineInfo, TimePoint } from "@lorebat/protocol";
import { formatDay, type CalendarView } from "@lorebat/engine/calendar";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { button, field } from "../form.js";
import { TimePointInput } from "./time-point-input.js";

export interface SpanPanelHost {
	readonly client: EngineClient;
	info(): TimelineInfo | null;
	/** The calendar the timeline shows, in which dates are entered. */
	calendar(): CalendarView | null;
}

type Span = TimelineInfo["span"];

export class SpanPanel {
	readonly element = h("div", { class: "editor span-panel" });
	private draft: Span | null = null;
	private inputs: { start: TimePointInput; end: TimePointInput; view: CalendarView } | null = null;
	private readonly summary = h("p", { class: "hint" });
	private readonly applyBtn = button("Apply", () => void this.apply(), { class: "primary" });
	private readonly revertBtn = button("Revert", () => this.revert());

	constructor(private readonly host: SpanPanelHost) {}

	/** Called when the panel opens, and when the timeline or its shown calendar changes. */
	refresh(): void {
		const info = this.host.info();
		const view = this.host.calendar();
		if (!info || !view) {
			this.inputs = null;
			clear(this.element, h("h2", null, "Timeline"), h("p", { class: "hint" }, "Loading…"));
			return;
		}
		if (!this.dirty()) this.draft = { ...info.span };
		if (this.inputs?.view === view) {
			if (!this.dirty()) {
				this.inputs.start.set(exact(info.span.minDay));
				this.inputs.end.set(exact(info.span.maxDay));
			}
			this.update();
			return;
		}
		const draft = this.draft!;
		const start = new TimePointInput(view, exact(draft.minDay), draft.minDay, (p) => this.edited("minDay", p), { exactOnly: true });
		const end = new TimePointInput(view, exact(draft.maxDay), draft.maxDay, (p) => this.edited("maxDay", p), { exactOnly: true });
		this.inputs = { start, end, view };
		clear(
			this.element,
			h("h2", null, "Timeline"),
			h(
				"p",
				{ class: "hint" },
				`The days the timeline holds exactly. Days before its start are the indeterminate past, days after its end the indeterminate future. Dates are in ${view.names.calendarName}, within its range.`,
			),
			h("section", null, field("Starts", start.element), field("Ends", end.element), this.summary),
			h("div", { class: "editor-actions" }, this.revertBtn, this.applyBtn),
		);
		this.update();
	}

	private dirty(): boolean {
		const span = this.host.info()?.span;
		return !!this.draft && !!span && (this.draft.minDay !== span.minDay || this.draft.maxDay !== span.maxDay);
	}

	private edited(which: keyof Span, p: TimePoint): void {
		if (p.state !== "exact" || !this.draft) return;
		this.draft = { ...this.draft, [which]: p.day };
		this.update();
	}

	private update(): void {
		const d = this.draft;
		const info = this.host.info();
		if (!d || !info) return;
		const days = d.maxDay - d.minDay + 1;
		const year = info.calendars[0]?.meanYear ?? 365.2425;
		const valid = d.minDay <= d.maxDay;
		this.summary.classList.toggle("validity", !valid);
		this.summary.textContent = valid
			? `${days.toLocaleString()} days, about ${Math.round(days / year).toLocaleString()} years.${this.dirty() ? ` Stored: ${this.describe(info.span)}.` : ""}`
			: "The timeline must start on or before the day it ends.";
		this.applyBtn.disabled = !valid || !this.dirty();
		this.revertBtn.disabled = !this.dirty();
	}

	private describe(span: Span): string {
		const view = this.host.calendar();
		return view ? `${formatDay(view, span.minDay).text} to ${formatDay(view, span.maxDay).text}` : `days ${span.minDay} to ${span.maxDay}`;
	}

	private revert(): void {
		const info = this.host.info();
		if (!info || !this.inputs) return;
		this.draft = { ...info.span };
		this.inputs = null;
		this.refresh();
	}

	private async apply(): Promise<void> {
		const d = this.draft;
		if (!d || d.minDay > d.maxDay) return;
		const r = await run(this.host.client, "timeline.setSpan", { minDay: d.minDay, maxDay: d.maxDay });
		if (r.status === "committed") this.update();
	}
}

function exact(day: number): TimePoint {
	return { state: "exact", day };
}
