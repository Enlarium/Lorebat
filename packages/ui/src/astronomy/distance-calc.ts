// The Distance calculator: two bodies' distance on the shown day, its least and greatest over a
// span, and their synodic period (docs/design/astronomy.md#display).
import type { EngineClient } from "@lorebat/client";
import type { AstronomyDistance, AstronomyInfo, Uuid } from "@lorebat/protocol";
import { clear, h } from "../dom.js";
import { showValue } from "./quantity.js";

export interface DistanceHost {
	readonly client: EngineClient;
	astronomy(): AstronomyInfo | null;
	system(): Uuid | null;
	day(): number | null;
}

export class DistanceCalculator {
	readonly element = h("div", { class: "editor as-distance" });
	private a: Uuid | null = null;
	private b: Uuid | null = null;
	/** Bumped per request, so a slow answer never overwrites a newer one. */
	private run = 0;

	constructor(private readonly host: DistanceHost) {}

	/** After the bodies or the system changed. */
	refresh(): void {
		void this.request();
	}

	/** After the shown day changed. */
	dayChanged(): void {
		void this.request();
	}

	private async request(): Promise<void> {
		const astro = this.host.astronomy();
		const system = this.host.system();
		if (!astro || system === null) {
			clear(this.element, h("h2", null, "Distance"), h("p", { class: "hint" }, astro ? "No solar system yet." : "Loading…"));
			return;
		}
		const bodies = astro.bodies.filter((b) => b.system === system && b.given.kind !== "system");
		const has = (id: Uuid | null) => bodies.some((b) => b.uuid === id);
		if (!has(this.a)) this.a = null;
		if (!has(this.b)) this.b = null;
		const pick = (value: Uuid | null, set: (v: Uuid | null) => void, label: string) => {
			const el = h("select", { "aria-label": label }, h("option", { value: "" }, "—"), bodies.map((b) => h("option", { value: b.uuid, selected: b.uuid === value }, `${"  ".repeat(b.depth - 1)}${b.given.name}`)));
			el.addEventListener("change", () => {
				set(el.value === "" ? null : el.value);
				void this.request();
			});
			return el;
		};
		const ms = astro.dayLengthMs;
		const result = h("div", { class: "as-distance-result" });
		// Keep the pickers while one has focus, so a refresh doesn't close an open list.
		const old = this.element.querySelector(".as-distance-result");
		if (old && this.element.contains(document.activeElement)) old.replaceWith(result);
		else
			clear(
				this.element,
				h("h2", null, "Distance"),
				h("div", null, pick(this.a, (v) => (this.a = v), "First body"), " to ", pick(this.b, (v) => (this.b = v), "Second body")),
				result,
			);
		const day = this.host.day();
		if (this.a === null || this.b === null || this.a === this.b || day === null) {
			result.textContent = "Pick two bodies.";
			return;
		}
		const run = ++this.run;
		const first: AstronomyDistance = await this.host.client.query("astronomy.distance", { a: this.a, b: this.b, day });
		// Over one synodic period when there is one, else a year of the home world or 365 days.
		const homeYear = astro.bodies.find((b) => b.uuid === astro.home)?.derived.period ?? null;
		const spanSeconds = first.synodicPeriod ?? homeYear ?? 365 * (ms / 1000);
		const span = Math.min(1e6, spanSeconds / (ms / 1000));
		const d = await this.host.client.query("astronomy.distance", { a: this.a, b: this.b, day, span });
		if (run !== this.run) return;
		clear(
			result,
			d.now === null
				? "Their positions can't be computed."
				: h(
						"dl",
						null,
						h("dt", null, "Now"),
						h("dd", null, showValue(d.now, "length", ms)),
						h("dt", null, `Over ${showValue(span * (ms / 1000), "time", ms)}`),
						h("dd", null, `${showValue(d.min, "length", ms)} to ${showValue(d.max, "length", ms)}`),
						d.synodicPeriod !== null ? [h("dt", null, "Synodic period"), h("dd", null, showValue(d.synodicPeriod, "time", ms))] : null,
					),
		);
	}
}
