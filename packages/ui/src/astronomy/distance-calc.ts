// The Distance calculator: two bodies' distance at the shown instant, its least and greatest over a
// span, and their synodic period (docs/astronomy/view.md).
import type { EngineClient } from "@lorebat/client";
import type { AstronomyDistance, AstronomyInfo, Uuid } from "@lorebat/protocol";
import { valueOf } from "@lorebat/engine/orbits";
import { clear, h } from "../dom.js";
import { distanceIcon } from "../icons.js";
import { empty, loading } from "../ui/message.js";
import type { Utility, UtilityPart } from "../utility/utility.js";
import { showValue } from "./quantity.js";

export interface DistanceHost {
	readonly client: EngineClient;
	astronomy(): AstronomyInfo | null;
	system(): Uuid | null;
	/** The instant shown, s. */
	t(): number | null;
}

export class DistanceCalculator implements Utility {
	readonly id = "distance";
	readonly label = "Distance";
	readonly kind = "calculator" as const;
	readonly icon = distanceIcon;
	readonly element = h("div", { class: "as-distance" });
	readonly view: UtilityPart = this;
	private a: Uuid | null = null;
	private b: Uuid | null = null;
	/** Bumped per request, so a slow answer never overwrites a newer one. */
	private run = 0;

	constructor(private readonly host: DistanceHost) {}

	/** After the bodies or the system changed. */
	refresh(): void {
		void this.request();
	}

	/** After the shown instant changed. */
	timeChanged(): void {
		void this.request();
	}

	private async request(): Promise<void> {
		const astro = this.host.astronomy();
		const system = this.host.system();
		if (!astro || system === null) {
			clear(this.element, astro ? empty("No solar system yet.") : loading());
			return;
		}
		const bodies = astro.bodies.filter((b) => b.system === system && b.given.class !== "belt");
		const has = (id: Uuid | null) => bodies.some((b) => b.uuid === id);
		if (!has(this.a)) this.a = null;
		if (!has(this.b)) this.b = null;
		const pick = (value: Uuid | null, set: (v: Uuid | null) => void, label: string) => {
			const el = h("select", { "aria-label": label }, h("option", { value: "" }, "—"), bodies.map((b) => h("option", { value: b.uuid, selected: b.uuid === value }, `${"  ".repeat(b.depth)}${b.given.name}`)));
			el.addEventListener("change", () => {
				set(el.value === "" ? null : el.value);
				void this.request();
			});
			return el;
		};
		const result = h("div", { class: "as-distance-result" });
		// Keep the pickers while one has focus, so a refresh doesn't close an open list.
		const old = this.element.querySelector(".as-distance-result");
		if (old && this.element.contains(document.activeElement)) old.replaceWith(result);
		else
			clear(
				this.element,
				h("div", null, pick(this.a, (v) => (this.a = v), "First body"), " to ", pick(this.b, (v) => (this.b = v), "Second body")),
				result,
			);
		const t = this.host.t();
		if (this.a === null || this.b === null || this.a === this.b || t === null) {
			result.textContent = "Pick two bodies.";
			return;
		}
		const run = ++this.run;
		const first: AstronomyDistance = await this.host.client.query("astronomy.distance", { a: this.a, b: this.b, t });
		// Over one synodic period when there is one, else the longer of their orbits, or a Julian year.
		const orbit = Math.max(...[this.a, this.b].map((id) => valueOf(astro.bodies.find((b) => b.uuid === id)!.derived, "period") ?? 0));
		const span = Math.min(1e6 * 86_400, first.synodicPeriod ?? (orbit > 0 ? orbit : 31_557_600));
		const d = await this.host.client.query("astronomy.distance", { a: this.a, b: this.b, t, span });
		if (run !== this.run) return;
		clear(
			result,
			d.now === null
				? "Their positions can't be computed."
				: h(
						"dl",
						null,
						h("dt", null, "Now"),
						h("dd", null, showValue(d.now, "length")),
						h("dt", null, `Over ${showValue(span, "time")}`),
						h("dd", null, `${showValue(d.min, "length")} to ${showValue(d.max, "length")}`),
						d.synodicPeriod !== null ? [h("dt", null, "Synodic period"), h("dd", null, showValue(d.synodicPeriod, "time"))] : null,
					),
		);
	}
}
