// The System and Body entries: one panel each, showing the thing or editing it
// (docs/astronomy/view.md).
import { h } from "../dom.js";

export interface InspectorPart {
	readonly element: HTMLElement;
	refresh(): void;
}

export type InspectorTab = "view" | "edit";

export interface InspectorHost {
	/** The tab shown, shared by every inspector. */
	tab(): InspectorTab;
	setTab(tab: InspectorTab): void;
	/** False in View Mode, which leaves the editors out. */
	editable(): boolean;
}

export class Inspector {
	private readonly viewBtn = h("button", { type: "button", onclick: () => this.pick("view") }, "View");
	private readonly editBtn = h("button", { type: "button", onclick: () => this.pick("edit") }, "Edit");
	private readonly tabs = h("div", { class: "segmented as-tabs", role: "group", "aria-label": "View or edit" }, this.viewBtn, this.editBtn);
	private readonly slot = h("div");
	readonly element = h("div", null, this.tabs, this.slot);

	constructor(
		private readonly host: InspectorHost,
		private readonly view: InspectorPart,
		private readonly edit: InspectorPart,
	) {}

	/** What is showing: the editor only in Edit Mode, on its tab. */
	get showing(): InspectorTab {
		return this.host.editable() ? this.host.tab() : "view";
	}

	refresh(): void {
		const showing = this.showing;
		this.tabs.hidden = !this.host.editable();
		this.viewBtn.setAttribute("aria-pressed", String(showing === "view"));
		this.editBtn.setAttribute("aria-pressed", String(showing === "edit"));
		const part = showing === "edit" ? this.edit : this.view;
		// Only moved when it changes: moving a focused element would take its focus.
		if (this.slot.firstChild !== part.element) this.slot.replaceChildren(part.element);
		part.refresh();
	}

	private pick(tab: InspectorTab): void {
		this.host.setTab(tab);
		this.refresh();
	}
}
