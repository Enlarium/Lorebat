// The Event editor: the selected event's fields, or a new-event form when none is selected.
// Each field of an existing event commits on its own (event.setName, event.setStart, …), as the
// wiki commits a body per pause; a new event is created in one event.create.
import type { EngineClient, Subscription } from "@lorebat/client";
import type { EntityData, TimePoint, Uuid } from "@lorebat/protocol";
import type { CalendarView } from "@lorebat/engine/calendar";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { button, field, textInput } from "../form.js";
import { TimePointInput } from "./time-point-input.js";
import { validityProblem } from "./time-point-form.js";

export interface EventPanelHost {
	readonly client: EngineClient;
	/** The calendar the timeline shows, in which dates are entered. */
	calendar(): CalendarView | null;
	/** The day new events start on. */
	defaultDay(): number;
	/** Selects an event on the timeline (null: none), which shows it here. */
	select(event: Uuid | null): void;
}

interface NewEvent {
	name: string;
	start: TimePoint;
	end: TimePoint;
	sameEnd: boolean;
	category: string;
	tags: string;
	description: string;
}

const KIND_LABEL: Record<string, string> = { birth: "Birth", death: "Death" };

export class EventPanel {
	readonly element = h("div", { class: "editor event-panel" });
	private event: Uuid | null = null;
	private sub: Subscription<(EntityData | null)[]> | null = null;
	private entity: EntityData | null = null;
	private draft: NewEvent | null = null;
	/** A push arrived while the user was typing here: redraw when focus leaves. */
	private stale = false;
	/** The new-event form's date inputs: they hold what is typed even before it is committed. */
	private newInputs: { start: TimePointInput; end: TimePointInput } | null = null;

	constructor(private readonly host: EventPanelHost) {
		this.element.addEventListener("focusout", (e) => {
			if (this.stale && !this.element.contains(e.relatedTarget as Node | null)) {
				this.stale = false;
				this.render();
			}
		});
	}

	/** Shows an event, or the new-event form. */
	async show(event: Uuid | null): Promise<void> {
		if (event !== null && event === this.event && this.sub) return;
		this.event = event;
		this.entity = null;
		if (event === null) {
			this.sub?.close();
			this.sub = null;
			this.render();
			return;
		}
		if (this.sub) await this.sub.update({ ids: [event] });
		else {
			this.sub = await this.host.client.subscribe("entity.get", { ids: [event] });
			this.sub.onChange((r) => this.changed(r));
		}
		if (this.event !== event) return;
		// Another event: draw it now, even if focus is still here (on Create, say).
		this.changed(this.sub.current, true);
	}

	close(): void {
		this.sub?.close();
		this.sub = null;
		this.event = null;
	}

	/** The calendar shown changed: dates are entered in the new one. */
	calendarChanged(): void {
		if (!this.element.contains(document.activeElement)) this.render();
		else this.stale = true;
	}

	/** The event's data arrived. A push while the user types here waits for focus to leave, unless `force`. */
	private changed(r: (EntityData | null)[], force = false): void {
		const e = r[0] ?? null;
		if (this.event === null || (e && e.uuid !== this.event)) return;
		if (!e) {
			// Deleted, or undone away.
			this.host.select(null);
			return;
		}
		this.entity = e;
		if (!force && this.element.contains(document.activeElement)) {
			// Keep the fields as they are while typing, but the heading can follow at once.
			this.stale = true;
			const heading = this.element.querySelector("h2");
			if (heading) heading.textContent = String(e["name"] ?? "Event");
		} else this.render();
	}

	private render(): void {
		const view = this.host.calendar();
		if (!view) {
			clear(this.element, h("p", { class: "hint" }, "Loading the calendar…"));
			return;
		}
		if (this.event === null) this.renderNew(view);
		else if (this.entity) this.renderEvent(view, this.entity);
		else clear(this.element, h("p", { class: "hint" }, "Loading…"));
	}

	// -----------------------------------------------------------------------
	// A new event

	private renderNew(view: CalendarView): void {
		const day = this.host.defaultDay();
		const d = (this.draft ??= { name: "", start: { state: "exact", day }, end: { state: "exact", day }, sameEnd: true, category: "", tags: "", description: "" });
		const create = button("Create event", () => void this.create(), { class: "primary" });
		const hint = h("p", { class: "hint validity" });
		const update = () => {
			const problem = d.sameEnd ? null : validityProblem(d.start, d.end);
			hint.textContent = problem ?? "";
			create.disabled = d.name.trim() === "" || startInput.value() === null || (!d.sameEnd && endInput.value() === null);
		};
		const startInput = new TimePointInput(view, d.start, day, (p) => {
			d.start = p;
			update();
		});
		const endInput = new TimePointInput(view, d.end, day, (p) => {
			d.end = p;
			update();
		});
		this.newInputs = { start: startInput, end: endInput };
		startInput.element.addEventListener("input", update);
		endInput.element.addEventListener("input", update);
		const endBox = h("div", { hidden: d.sameEnd }, endInput.element);
		const same = h("input", { type: "checkbox", checked: d.sameEnd });
		same.addEventListener("change", () => {
			d.sameEnd = same.checked;
			endBox.hidden = d.sameEnd;
			update();
		});
		const name = textInput(d.name, (v) => {
			d.name = v;
			update();
		}, { placeholder: "What happened?", "aria-label": "Name" });
		name.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !create.disabled) void this.create();
		});
		clear(
			this.element,
			h("h2", null, "New event"),
			field("Name", name),
			field("Start", startInput.element),
			h("label", { class: "field-check" }, same, " Ends on the same day it starts"),
			endBox,
			hint,
			...this.detailFields(d, () => undefined),
			h("div", { class: "editor-actions" }, create),
			h("p", { class: "hint" }, "Click an event on the timeline to edit it."),
		);
		update();
	}

	private async create(): Promise<void> {
		const d = this.draft;
		const start = this.newInputs?.start.value() ?? null;
		const end = d?.sameEnd ? start : (this.newInputs?.end.value() ?? null);
		if (!d || !start || !end) return;
		const r = await run(this.host.client, "event.create", {
			name: d.name,
			start,
			end,
			...(d.category.trim() ? { category: d.category } : {}),
			tags: splitTags(d.tags),
			description: d.description,
		});
		if (r.status !== "committed") return;
		this.draft = null;
		this.host.select(r.created[0] ?? null);
	}

	// -----------------------------------------------------------------------
	// An existing event

	private renderEvent(view: CalendarView, e: EntityData): void {
		const id = e.uuid;
		const client = this.host.client;
		const start = e["start"] as TimePoint;
		const end = e["end"] as TimePoint;
		const fallback = this.host.defaultDay();
		const problem = validityProblem(start, end);
		const sameEnd = JSON.stringify(start) === JSON.stringify(end);
		const startInput = new TimePointInput(view, start, fallback, (p) => {
			void run(client, "event.setStart", { event: id, point: p }).then(() => {
				if (same.checked) void run(client, "event.setEnd", { event: id, point: p });
			});
		});
		const endInput = new TimePointInput(view, end, fallback, (p) => void run(client, "event.setEnd", { event: id, point: p }));
		const endBox = h("div", { hidden: sameEnd }, endInput.element);
		const same = h("input", { type: "checkbox", checked: sameEnd });
		same.addEventListener("change", () => {
			endBox.hidden = same.checked;
			if (same.checked) void run(client, "event.setEnd", { event: id, point: start });
		});
		const name = textInput(String(e["name"] ?? ""), () => undefined, { "aria-label": "Name" });
		name.addEventListener("change", () => {
			if (name.value.trim() === "") name.value = String(e["name"] ?? "");
			else void run(client, "event.setName", { event: id, name: name.value });
		});
		const details = {
			category: String(e["category"] ?? ""),
			tags: ((e["tags"] as string[] | undefined) ?? []).join(", "),
			description: String(e["description"] ?? ""),
		};
		const kind = KIND_LABEL[String(e["kind"])];
		clear(
			this.element,
			h("h2", null, String(e["name"] ?? "Event")),
			kind ? h("p", { class: "hint" }, `${kind} event. Deleting it sets its dates to unknown.`) : null,
			field("Name", name),
			field("Start", startInput.element),
			h("label", { class: "field-check" }, same, " Ends on the same day it starts"),
			endBox,
			problem ? h("p", { class: "hint validity" }, problem, " It is kept, with a warning.") : null,
			...this.detailFields(details, (k) => void run(client, "event.setDetails", { event: id, [k]: k === "tags" ? splitTags(details.tags) : details[k] })),
			h(
				"div",
				{ class: "editor-actions" },
				h("a", { href: `#/p/${id}`, class: "button" }, "Open in the wiki"),
				button("Clear selection", () => this.host.select(null)),
				button(kind ? "Clear dates" : "Delete", () => void this.remove(id, kind !== undefined), { class: "danger" }),
			),
		);
	}

	private async remove(id: Uuid, birthOrDeath: boolean): Promise<void> {
		if (!birthOrDeath && !window.confirm("Delete this event?")) return;
		const r = await run(this.host.client, "event.delete", { event: id });
		if (r.status === "committed" && !birthOrDeath) this.host.select(null);
	}

	/** Category, tags and description. `commit` is called with a field's name when it changes. */
	private detailFields(d: { category: string; tags: string; description: string }, commit: (k: "category" | "tags" | "description") => void): HTMLElement[] {
		const input = (k: "category" | "tags", attrs: Record<string, unknown>) => {
			const el = textInput(d[k], (v) => (d[k] = v), attrs);
			el.addEventListener("change", () => commit(k));
			return el;
		};
		const description = h("textarea", { rows: 4, value: d.description, "aria-label": "Description" });
		description.addEventListener("input", () => (d.description = description.value));
		description.addEventListener("change", () => commit("description"));
		return [field("Category", input("category", { placeholder: "none" })), field("Tags", input("tags", { placeholder: "comma, separated" })), field("Description", description)];
	}
}

function splitTags(text: string): string[] {
	const out: string[] = [];
	for (const t of text.split(",")) {
		const tag = t.trim();
		if (tag && !out.includes(tag)) out.push(tag);
	}
	return out;
}
