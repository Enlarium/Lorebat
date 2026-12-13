// The Event editor: the selected event's fields, or a new-event form when none is selected.
// Each field of an existing event commits on its own (event.setName, event.setStart, …), as the
// wiki commits a body per pause; a new event is created in one event.create.
// Its View part reads the selected event; its Edit part edits it. The frame draws the heading,
// the View/Edit toggle, Delete and the links (docs/app/utilities.md).
import type { EngineClient, Subscription } from "@lorebat/client";
import type { EntityData, TimePoint, Uuid } from "@lorebat/protocol";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { field, textInput } from "../ui/form.js";
import { empty, loading, note, setValidity, validity } from "../ui/message.js";
import { facts, type FactRow } from "../ui/table.js";
import { wikiAction } from "../ui/link.js";
import { eventIcon } from "../icons.js";
import { StaleGuard } from "../utility/stale.js";
import type { Utility, UtilityAction, UtilityMode, UtilityPart, UtilityRemove } from "../utility/utility.js";
import { TimePointInput } from "./time-point-input.js";
import { describePoint, validityProblem, type Reckoning } from "./time-point-form.js";

export interface EventPanelHost {
	readonly client: EngineClient;
	/** The calendar the timeline shows, in which moments are entered: null for the counter, undefined while it loads. */
	calendar(): Reckoning | undefined;
	/** The instant new events start at. */
	defaultInstant(): number;
	/** Selects an event on the timeline (null: none), which shows it here. */
	select(event: Uuid | null): void;
	/** The event selected on the timeline. */
	selected(): Uuid | null;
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

export class EventPanel implements Utility {
	readonly id = "event";
	readonly label = "Event";
	readonly kind = "inspector" as const;
	readonly commit = "live" as const;
	readonly icon = eventIcon;
	private readonly viewEl = h("div", { class: "event-panel" });
	private readonly editEl = h("div", { class: "event-panel" });
	readonly view: UtilityPart = { element: this.viewEl, refresh: () => this.render() };
	readonly edit: UtilityPart = { element: this.editEl, refresh: () => this.render() };
	private event: Uuid | null = null;
	private sub: Subscription<(EntityData | null)[]> | null = null;
	private entity: EntityData | null = null;
	private draft: NewEvent | null = null;
	/** The new-event form's date inputs: they hold what is typed even before it is committed. */
	private newInputs: { start: TimePointInput; end: TimePointInput } | null = null;
	private readonly guard: StaleGuard;
	private update: () => void = () => undefined;
	/** Whether the new-event form holds enough to create an event. */
	private canCreate = false;

	constructor(private readonly host: EventPanelHost) {
		this.guard = new StaleGuard(this.editEl, () => this.render());
	}

	bind(update: () => void): void {
		this.update = update;
	}

	open(): void {
		void this.show(this.host.selected());
	}

	subject(mode: UtilityMode): string | null {
		if (this.event === null) return mode === "edit" ? "New event" : null;
		return this.entity ? String(this.entity["name"] ?? "Event") : null;
	}

	actions(mode: UtilityMode): UtilityAction[] {
		if (this.event === null) return mode === "edit" ? [{ label: "Create event", style: "primary", disabled: !this.canCreate, run: () => this.create() }] : [];
		return [wikiAction(this.event), { label: "Clear selection", run: () => this.host.select(null) }];
	}

	remove(): UtilityRemove | null {
		const e = this.entity;
		if (this.event === null || !e) return null;
		const birthOrDeath = KIND_LABEL[String(e["kind"])] !== undefined;
		const id = this.event;
		return {
			label: birthOrDeath ? "Clear dates" : "Delete",
			confirm: birthOrDeath ? null : "Delete this event?",
			run: async () => {
				const r = await run(this.host.client, "event.delete", { event: id });
				if (r.status === "committed" && !birthOrDeath) this.host.select(null);
			},
		};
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
		this.guard.request();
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
		if (!this.guard.request(force)) this.update();
	}

	/** Draws both parts; the frame shows the one for the mode. */
	private render(): void {
		const view = this.host.calendar();
		if (view === undefined) {
			clear(this.viewEl, loading("the calendar"));
			clear(this.editEl, loading("the calendar"));
			return;
		}
		if (this.event === null) {
			clear(this.viewEl, empty("Click an event on the timeline to see it."));
			this.renderNew(view);
		} else if (this.entity) {
			this.renderReadOnly(view, this.entity);
			this.renderEvent(view, this.entity);
		} else {
			clear(this.viewEl, loading());
			clear(this.editEl, loading());
		}
		this.update();
	}

	// -----------------------------------------------------------------------
	// A new event

	private renderNew(view: Reckoning): void {
		const t = this.host.defaultInstant();
		const d = (this.draft ??= { name: "", start: { state: "exact", t }, end: { state: "exact", t }, sameEnd: true, category: "", tags: "", description: "" });
		const create = { disabled: true };
		const hint = validity();
		const update = () => {
			const problem = d.sameEnd ? null : validityProblem(d.start, d.end);
			setValidity(hint, problem ?? "");
			create.disabled = d.name.trim() === "" || startInput.value() === null || (!d.sameEnd && endInput.value() === null);
			this.canCreate = !create.disabled;
			this.update();
		};
		const startInput = new TimePointInput(view, d.start, t, (p) => {
			d.start = p;
			update();
		});
		const endInput = new TimePointInput(view, d.end, t, (p) => {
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
			this.editEl,
			field("Name", name),
			field("Start", startInput.element),
			h("label", { class: "field-check" }, same, " Ends when it starts"),
			endBox,
			hint,
			...this.detailFields(d, () => undefined),
			note("Click an event on the timeline to edit it."),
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
	// Reading an event (View Mode)

	private renderReadOnly(view: Reckoning, e: EntityData): void {
		const start = describePoint(view, e["start"] as TimePoint);
		const end = describePoint(view, e["end"] as TimePoint);
		const kind = KIND_LABEL[String(e["kind"])];
		const rows: FactRow[] = [
			...(start === end ? ([["When", start]] as FactRow[]) : ([["Start", start], ["End", end]] as FactRow[])),
			["Category", String(e["category"] ?? "")],
			["Tags", ((e["tags"] as string[] | undefined) ?? []).join(", ")],
			["Description", String(e["description"] ?? "")],
		];
		clear(this.viewEl, kind ? note(`${kind} event.`) : null, facts(rows));
	}

	// -----------------------------------------------------------------------
	// An existing event

	private renderEvent(view: Reckoning, e: EntityData): void {
		const id = e.uuid;
		const client = this.host.client;
		const start = e["start"] as TimePoint;
		const end = e["end"] as TimePoint;
		const fallback = this.host.defaultInstant();
		const problem = validityProblem(start, end);
		const sameEnd = JSON.stringify(start) === JSON.stringify(end);
		const startInput = new TimePointInput(view, start, fallback, (p) => {
			void run(client, "event.setStart", { event: id, point: p }).then((r) => {
				if (r.status !== "committed") this.render();
				else if (same.checked) setEnd(p);
			});
		});
		// A refused change redraws the fields, so they don't show a date that wasn't stored.
		const setEnd = (p: TimePoint) =>
			void run(client, "event.setEnd", { event: id, point: p }).then((r) => {
				if (r.status !== "committed") this.render();
			});
		const endInput = new TimePointInput(view, end, fallback, setEnd);
		const endBox = h("div", { hidden: sameEnd }, endInput.element);
		const same = h("input", { type: "checkbox", checked: sameEnd });
		same.addEventListener("change", () => {
			endBox.hidden = same.checked;
			if (same.checked) setEnd(start);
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
			this.editEl,
			kind ? note(`${kind} event. Deleting it sets its dates to unknown.`) : null,
			field("Name", name),
			field("Start", startInput.element),
			h("label", { class: "field-check" }, same, " Ends when it starts"),
			endBox,
			problem ? h("p", { class: "hint validity" }, problem, " It is saved anyway.") : null,
			...this.detailFields(details, (k) => void run(client, "event.setDetails", { event: id, [k]: k === "tags" ? splitTags(details.tags) : details[k] })),
		);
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
