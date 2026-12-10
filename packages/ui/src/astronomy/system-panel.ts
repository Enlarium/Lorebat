// The System editor: the shown system's central body, its age, and the timeline's home world; the
// System viewer shows the rest (docs/design/astronomy.md#tie-to-the-timeline). A system is a tree
// of bodies around one central body; a project may have several, picked in the toolbar.
import type { EngineClient } from "@lorebat/client";
import type { AstronomyInfo, Uuid } from "@lorebat/protocol";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { button, field, textInput } from "../form.js";
import { systemDraft } from "./body-panel.js";
import { helpLabel } from "./field-help.js";
import { formatDecimal, parseQuantity } from "./quantity.js";

export interface SystemPanelHost {
	readonly client: EngineClient;
	astronomy(): AstronomyInfo | null;
	system(): Uuid | null;
	select(id: Uuid | null): void;
}

export class SystemPanel {
	readonly element = h("div", { class: "editor as-system-panel" });

	constructor(private readonly host: SystemPanelHost) {}

	refresh(): void {
		if (this.element.contains(document.activeElement) && document.activeElement?.matches("input, select, textarea")) return;
		this.render();
	}

	private render(): void {
		const astro = this.host.astronomy();
		if (!astro) {
			clear(this.element, h("h2", null, "System"), h("p", { class: "hint" }, "Loading…"));
			return;
		}
		const sys = astro.bodies.find((b) => b.uuid === this.host.system());
		if (!sys) {
			clear(
				this.element,
				h("h2", null, "System"),
				h("p", { class: "hint" }, "The project has no solar system yet. A system is a central body, usually a star, and everything that orbits it."),
				button("Create a system", () => void createSystem(this.host.client, this.host.select), { class: "primary" }),
			);
			return;
		}
		const name = textInput(sys.given.name, () => {}, { "aria-label": "Central body's name" });
		const commitName = async () => {
			const v = name.value.trim();
			if (v === "" || v === sys.given.name) return;
			await run(this.host.client, "body.edit", { body: sys.uuid, draft: { ...sys.given, name: v } });
		};
		name.addEventListener("change", () => void commitName());
		name.addEventListener("keydown", (e) => e.key === "Enter" && void commitName());
		const age = textInput(sys.given.age ? formatDecimal(sys.given.age) : "", () => {}, { class: "as-num", "aria-label": "System age, billion years", placeholder: "4.6" });
		const commitAge = async () => {
			const text = age.value.trim();
			const draft = { ...sys.given };
			if (text === "") delete draft.age;
			else {
				const r = parseQuantity({ text, unit: "gigayear" }, "Age");
				if (!r.ok || !r.value) return;
				draft.age = r.value as NonNullable<typeof draft.age>;
			}
			if (JSON.stringify(draft.age) !== JSON.stringify(sys.given.age)) await run(this.host.client, "body.edit", { body: sys.uuid, draft });
		};
		age.addEventListener("change", () => void commitAge());
		clear(
			this.element,
			h("h2", null, "System"),
			field("Central body", name),
			field(helpLabel("age"), age, h("span", { class: "hint" }, "billion years")),
			h(
				"p",
				{ class: "hint" },
				"Moments are kept as time since t = 0, the same on every world. A calendar kept on a world counts that world's solar days: choose its bodies in the Calendars editor of the timeline.",
			),
			astro.systems.length > 1 ? h("p", { class: "hint" }, `This project has ${astro.systems.length} systems; pick one in the toolbar.`) : null,
		);
	}
}

export async function createSystem(client: EngineClient, select: (id: Uuid | null) => void): Promise<void> {
	const name = window.prompt("Name of the system's star", "Sun");
	if (!name?.trim()) return;
	const r = await run(client, "body.create", { draft: { ...systemDraft(), name: name.trim() } });
	if (r.status === "committed") select(r.created[0] ?? null);
}
