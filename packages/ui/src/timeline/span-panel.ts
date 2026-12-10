// The Timeline editor: the timeline's span, the instants it holds exactly
// (docs/format/calendars.md#timeline-and-calendars). Moments are entered in the calendar the
// timeline shows, or as counter values; Apply sends one timeline.setSpan, which asks before making
// dates outside it indeterminate.
import type { EngineClient } from "@lorebat/client";
import type { TimelineInfo, TimePoint } from "@lorebat/protocol";
import { formatCounter, formatDuration, formatInstant, JULIAN_YEAR } from "@lorebat/engine/calendar";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { button, field } from "../form.js";
import { TimePointInput } from "./time-point-input.js";
import type { Reckoning } from "./time-point-form.js";

export interface SpanPanelHost {
	readonly client: EngineClient;
	info(): TimelineInfo | null;
	/** The calendar the timeline shows, in which moments are entered: null for the counter, undefined while it loads. */
	calendar(): Reckoning | undefined;
}

type Span = TimelineInfo["span"];

export class SpanPanel {
	readonly element = h("div", { class: "editor span-panel" });
	private draft: Span | null = null;
	private inputs: { start: TimePointInput; end: TimePointInput; view: Reckoning } | null = null;
	private readonly summary = h("p", { class: "hint" });
	private readonly applyBtn = button("Apply", () => void this.apply(), { class: "primary" });
	private readonly revertBtn = button("Revert", () => this.revert());

	constructor(private readonly host: SpanPanelHost) {}

	/** Called when the panel opens, and when the timeline or its shown calendar changes. */
	refresh(): void {
		const info = this.host.info();
		const view = this.host.calendar();
		if (!info || view === undefined) {
			this.inputs = null;
			clear(this.element, h("h2", null, "Timeline"), h("p", { class: "hint" }, "Loading…"));
			return;
		}
		if (!this.dirty()) this.draft = { ...info.span };
		if (this.inputs?.view === view) {
			if (!this.dirty()) {
				this.inputs.start.set(exact(info.span.min));
				this.inputs.end.set(exact(info.span.max));
			}
			this.update();
			return;
		}
		const draft = this.draft!;
		const start = new TimePointInput(view, exact(draft.min), draft.min, (p) => this.edited("min", p), { exactOnly: true });
		const end = new TimePointInput(view, exact(draft.max), draft.max, (p) => this.edited("max", p), { exactOnly: true });
		this.inputs = { start, end, view };
		clear(
			this.element,
			h("h2", null, "Timeline"),
			h(
				"p",
				{ class: "hint" },
				`The moments the timeline holds exactly. Moments before its start are the indeterminate past, moments after its end the indeterminate future. ${view ? `Dates are in ${view.names.calendarName}, within its range.` : "Moments are entered as time since t = 0."}`,
			),
			h("section", null, field("Starts", start.element), field("Ends", end.element), this.summary),
			h("div", { class: "editor-actions" }, this.revertBtn, this.applyBtn),
		);
		this.update();
	}

	private dirty(): boolean {
		const span = this.host.info()?.span;
		return !!this.draft && !!span && (this.draft.min !== span.min || this.draft.max !== span.max);
	}

	private edited(which: keyof Span, p: TimePoint): void {
		if (p.state !== "exact" || !this.draft) return;
		this.draft = { ...this.draft, [which]: p.t };
		this.update();
	}

	private update(): void {
		const d = this.draft;
		const info = this.host.info();
		if (!d || !info) return;
		const seconds = d.max - d.min + 1;
		const valid = d.min <= d.max;
		this.summary.classList.toggle("validity", !valid);
		this.summary.textContent = valid
			? `${formatDuration(seconds, false)}, about ${Math.round(seconds / JULIAN_YEAR).toLocaleString()} Julian years.${this.dirty() ? ` Stored: ${this.describe(info.span)}.` : ""}`
			: "The timeline must start on or before the moment it ends.";
		this.applyBtn.disabled = !valid || !this.dirty();
		this.revertBtn.disabled = !this.dirty();
	}

	private describe(span: Span): string {
		const view = this.host.calendar();
		return view ? `${formatInstant(view, span.min).text} to ${formatInstant(view, span.max).text}` : `${formatCounter(span.min)} to ${formatCounter(span.max)}`;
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
		if (!d || d.min > d.max) return;
		const r = await run(this.host.client, "timeline.setSpan", { min: d.min, max: d.max });
		if (r.status === "committed") this.update();
	}
}

function exact(t: number): TimePoint {
	return { state: "exact", t };
}
