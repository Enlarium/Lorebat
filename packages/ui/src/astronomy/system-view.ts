// The System viewer: the shown system at a glance, read-only, in View and Edit mode alike
// (docs/design/astronomy.md#display). Its name and home world are edited in the System editor.
import type { AstronomyInfo, BodyClass, Uuid } from "@lorebat/protocol";
import { valueOf } from "@lorebat/engine/orbits";
import { clear, h } from "../dom.js";
import { showValue } from "./quantity.js";

export interface SystemViewHost {
	astronomy(): AstronomyInfo | null;
	system(): Uuid | null;
	select(id: Uuid | null): void;
}

const PLURALS: [BodyClass, string, string][] = [
	["star", "star", "stars"],
	["remnant", "stellar remnant", "stellar remnants"],
	["giant", "giant", "giants"],
	["terrestrial", "terrestrial body", "terrestrial bodies"],
	["minor", "minor body", "minor bodies"],
	["belt", "belt or ring", "belts and rings"],
];

function fact(term: string, value: Node | string | (Node | string)[]): Node[] {
	return [h("dt", null, term), h("dd", null, value)];
}

export class SystemViewer {
	readonly element = h("div", { class: "editor as-system-view" });

	constructor(private readonly host: SystemViewHost) {}

	refresh(): void {
		const astro = this.host.astronomy();
		if (!astro) {
			clear(this.element, h("h2", null, "System"), h("p", { class: "hint" }, "Loading…"));
			return;
		}
		const sys = astro.bodies.find((b) => b.uuid === this.host.system());
		if (!sys) {
			clear(this.element, h("h2", null, "System"), h("p", { class: "hint" }, "The project has no solar system yet. Create one in the System editor."));
			return;
		}
		const inSystem = astro.bodies.filter((b) => b.system === sys.uuid && b.uuid !== sys.uuid);
		const link = (id: Uuid, name: string) => h("button", { type: "button", class: "link", onclick: () => this.host.select(id) }, name);
		const counts = PLURALS.map(([k, one, many]) => [inSystem.filter((b) => b.given.class === k).length, one, many] as const)
			.filter(([n]) => n > 0)
			.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
		const warned = [sys, ...inSystem].filter((b) => b.warnings.length > 0);
		clear(
			this.element,
			h("h2", null, sys.given.name),
			h(
				"dl",
				{ class: "as-facts" },
				fact("At the centre", link(sys.uuid, sys.given.name)),
				fact("Age", showValue(valueOf(sys.derived, "age"), "time")),
				fact("Bodies", counts.length === 0 ? "None" : counts.join(", ")),
				fact("Total mass", showValue(valueOf(sys.derived, "totalMass"), "mass")),
				fact("Warnings", warned.length === 0 ? "None" : h("ul", { class: "as-warn-list" }, warned.map((b) => h("li", null, link(b.uuid, b.given.name), `: ${b.warnings.map((w) => w.message).join("; ")}`)))),
			),
			astro.systems.length > 1 ? h("p", { class: "hint" }, `This project has ${astro.systems.length} systems; pick one in the toolbar.`) : null,
		);
	}
}
