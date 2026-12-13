// The Body viewer: the selected body's whole sheet, given and computed, read-only, in View and Edit
// mode alike (docs/astronomy/view.md). While the Body editor holds unsaved changes, it
// shows the draft solved with the rest of the system, and says so.
import type { AstronomyInfo, Uuid } from "@lorebat/protocol";
import { clear, h } from "../dom.js";
import { empty, loading } from "../ui/message.js";
import type { BodyPreview } from "./body-panel.js";
import { bodySheet } from "./derived-table.js";

export interface BodyViewHost {
	astronomy(): AstronomyInfo | null;
	selected(): Uuid | null;
	/** The Body editor's unsaved draft, solved, if any. */
	preview(): { id: Uuid; value: BodyPreview } | null;
}

export class BodyViewer {
	readonly element = h("div", { class: "as-body-view" });

	constructor(private readonly host: BodyViewHost) {}

	refresh(): void {
		const a = this.host.astronomy();
		const b = a?.bodies.find((x) => x.uuid === this.host.selected()) ?? null;
		if (!a || !b) {
			clear(this.element, a ? empty("Select a body in the list or the orrery.") : loading());
			return;
		}
		const preview = this.host.preview();
		const p = preview?.id === b.uuid ? preview.value : null;
		const given = p?.given ?? b.given;
		const parent = given.parent === null ? null : (a.bodies.find((x) => x.uuid === given.parent)?.given.name ?? null);
		clear(
			this.element,
			bodySheet({
				given,
				derived: p?.derived ?? b.derived,
				warnings: p?.warnings ?? b.warnings,
				parentName: parent,
				pending: p !== null,
			}),
		);
	}
}
