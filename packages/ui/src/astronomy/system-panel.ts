// The System editor: the shown system's name and the timeline's home world; the System viewer
// shows the rest
// (docs/design/astronomy.md#tie-to-the-timeline). One system per project for now; the format
// allows several, and a second appears in the toolbar's system picker.
import type { EngineClient } from "@lorebat/client";
import type { AstronomyInfo, Uuid } from "@lorebat/protocol";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { button, field, select, textInput } from "../form.js";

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
				h("p", { class: "hint" }, "The project has no solar system yet. A system is the centre its bodies orbit: add a star at its centre, then planets around it."),
				button("Create a system", () => void createSystem(this.host.client, this.host.select), { class: "primary" }),
			);
			return;
		}
		const name = textInput(sys.given.name, () => {}, { "aria-label": "System name" });
		const commitName = async () => {
			const v = name.value.trim();
			if (v === "" || v === sys.given.name) return;
			await run(this.host.client, "body.edit", { body: sys.uuid, draft: { ...sys.given, name: v } });
		};
		name.addEventListener("change", () => void commitName());
		name.addEventListener("keydown", (e) => e.key === "Enter" && void commitName());
		const worlds = astro.bodies.filter((b) => b.given.kind !== "system" && b.given.orbit !== undefined);
		const home = select(
			[["", "None"], ...worlds.map((b) => [b.uuid, `${"  ".repeat(Math.max(0, b.depth - 1))}${b.given.name}`] as [string, string])],
			astro.home ?? "",
			(v) => void run(this.host.client, "timeline.setHome", { body: v === "" ? null : v }),
			{ "aria-label": "Home world" },
		);
		const homeBody = astro.bodies.find((b) => b.uuid === astro.home);
		clear(
			this.element,
			h("h2", null, "System"),
			field("Name", name),
			field("Home world", home),
			h(
				"p",
				{ class: "hint" },
				"The home world is the body whose days the timeline counts. Its solar day and year can be applied to the timeline in the Astronomical editor.",
			),
			homeBody && homeBody.system !== sys.uuid ? h("p", { class: "hint" }, `The home world, ${homeBody.given.name}, is in another system.`) : null,
			astro.systems.length > 1 ? h("p", { class: "hint" }, `This project has ${astro.systems.length} systems; pick one in the toolbar.`) : null,
		);
	}
}

export async function createSystem(client: EngineClient, select: (id: Uuid | null) => void): Promise<void> {
	const name = window.prompt("Name of the system", "Home system");
	if (!name?.trim()) return;
	const r = await run(client, "body.create", { draft: { name: name.trim(), kind: "system", parent: null } });
	if (r.status === "committed") select(r.created[0] ?? null);
}
