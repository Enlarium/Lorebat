// The wiki toolbar's calendar and day: what dates in live values are written in, and the cursor
// they are taken at (docs/wiki/live-values.md).
import type { EngineClient, Subscription } from "@lorebat/client";
import type { CompiledCalendarData, TimelineInfo, Uuid } from "@lorebat/protocol";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { DateButton } from "../date-button.js";

export class ReferenceDate {
	private readonly select = h("select", { title: "Calendar that dates and ages are written in" });
	private readonly date: DateButton;
	readonly nodes: Node[];
	private info: TimelineInfo | null = null;
	private compiled: CompiledCalendarData | null = null;
	private sub: Subscription<TimelineInfo> | null = null;
	private opened = false;

	constructor(private readonly client: EngineClient) {
		// Picking a day moves the current cursor, and leaves any inspection of another.
		this.date = new DateButton("Current day, time since t = 0", (t) => void run(client, "view.setCursors", { current: t, inspection: null }));
		this.select.addEventListener("change", () => {
			const calendar: Uuid | null = this.select.value === "" ? null : this.select.value;
			void run(client, "view.setDisplay", { view: "wiki", calendar });
		});
		this.nodes = [h("span", { class: "hint" }, "Today"), this.select, ...this.date.nodes];
	}

	async open(): Promise<void> {
		if (this.opened) return;
		this.opened = true;
		const sub = await this.client.subscribe("timeline.info", {});
		if (!this.opened || this.sub) return sub.close();
		this.sub = sub;
		sub.onChange((i) => void this.update(i));
		await this.update(sub.current);
	}

	close(): void {
		this.opened = false;
		this.sub?.close();
		this.sub = null;
	}

	private async update(info: TimelineInfo): Promise<void> {
		this.info = info;
		const id = info.display.wiki;
		clear(
			this.select,
			h("option", { value: "", selected: id === null }, "Counter (SI)"),
			info.calendars.map((c) => h("option", { value: c.id, selected: c.id === id }, c.name)),
		);
		this.render();
		const cal = info.calendars.find((c) => c.id === id);
		if (!cal || this.compiled?.key === cal.key) return;
		const compiled = await this.client.query("calendar.compiled", { calendar: cal.id });
		if (compiled.calendar !== this.info.display.wiki) return;
		this.compiled = compiled;
		this.render();
	}

	private render(): void {
		const i = this.info;
		if (!i) return;
		const view = this.compiled && this.compiled.calendar === i.display.wiki ? this.compiled.view : null;
		this.date.show(view, i.cursors.inspection ?? i.cursors.current, false);
	}
}
