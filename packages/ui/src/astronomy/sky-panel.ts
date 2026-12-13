// The Sky position and Occultations calculators: docs/astronomy/view.md.
//
// Sky position: the other bodies of the system as seen from an observer at the shown instant, from
// its center or from a place on it. Occultations: eclipses and transits found by a search from the
// shown instant over a span, each result a link to its peak. Moments are shown in the display
// calendar of the astronomy view, or on the counter.
import type { AstronomyEclipses, AstronomyInfo, AstronomySky, BodyInfo, Uuid } from "@lorebat/protocol";
import { valueOf } from "@lorebat/engine/orbits";
import type { EngineClient } from "@lorebat/client";
import { formatCounter, formatInstant, type CalendarView } from "@lorebat/engine/calendar";
import { clear, h } from "../dom.js";
import { occultationIcon, skyPositionIcon } from "../icons.js";
import type { Utility, UtilityPart } from "../utility/utility.js";
import { LiveQuery } from "../timeline/live.js";

export interface SkyHost {
	client: EngineClient;
	astronomy(): AstronomyInfo | null;
	system(): Uuid | null;
	/** The instant shown, s. */
	t(): number | null;
	setT(t: number): void;
	/** The display calendar; null for the counter. */
	calendar(): CalendarView | null;
}

const SPANS: [string, number][] = [
	["1 year", 1],
	["10 years", 10],
	["100 years", 100],
];
const KIND: Record<string, string> = { solar: "Solar eclipse", lunar: "Lunar eclipse", transit: "Transit" };

/** Right ascension in hours and minutes. */
export function showRa(deg: number): string {
	const minutes = Math.round((deg / 15) * 60) % (24 * 60);
	return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/** A signed angle in degrees, to a tenth. */
export function showDeg(deg: number, signed = true): string {
	const t = deg.toFixed(1);
	return signed && deg >= 0 ? `+${t}°` : `${t.replace("-", "−")}°`;
}

/** An instant as its date and local time in the display calendar (an hour being a 24th of its day), or on the counter. */
export function showMoment(view: CalendarView | null, t: number): string {
	const s = Math.round(t);
	return view ? formatInstant(view, s).text : formatCounter(s);
}

/** The observer picker both calculators start with: a planet first. */
abstract class ObserverCalculator implements Utility {
	abstract readonly id: string;
	abstract readonly label: string;
	abstract readonly icon: () => SVGSVGElement;
	readonly kind = "calculator" as const;
	readonly view: UtilityPart = this;
	abstract refresh(): void;
	readonly element: HTMLElement;
	protected readonly observerSelect = h("select", { "aria-label": "Observer" });
	protected observer: Uuid | null = null;

	constructor(
		protected readonly host: SkyHost,
		className: string,
	) {
		this.element = h("div", { class: className });
		this.observerSelect.addEventListener("change", () => {
			this.observer = this.observerSelect.value || null;
			this.observerChanged();
		});
	}

	protected abstract observerChanged(): void;

	/** The system's bodies into the picker, keeping the observer while it is still there. */
	protected refreshObservers(): void {
		const a = this.host.astronomy();
		const system = this.host.system();
		const bodies = a && system ? a.bodies.filter((b) => b.system === system && b.given.class !== "belt") : [];
		if (!bodies.some((b) => b.uuid === this.observer)) {
			this.observer = (bodies.find((b) => b.depth === 1 && b.given.class !== "star") ?? bodies[0])?.uuid ?? null;
		}
		clear(this.observerSelect, bodies.map((b) => h("option", { value: b.uuid, selected: b.uuid === this.observer }, `${"  ".repeat(b.depth)}${b.given.name}`)));
	}

	protected name(id: Uuid): string {
		return this.host.astronomy()?.bodies.find((b) => b.uuid === id)?.given.name ?? "?";
	}
}

/** Sky position: the other bodies as seen from the observer on the shown day, live. */
export class SkyCalculator extends ObserverCalculator {
	readonly id = "sky";
	readonly label = "Sky position";
	readonly icon = skyPositionIcon;
	private readonly latInput = h("input", { type: "text", class: "as-angle", placeholder: "lat", "aria-label": "Latitude, degrees" });
	private readonly lonInput = h("input", { type: "text", class: "as-angle", placeholder: "lon", "aria-label": "Longitude, degrees" });
	private readonly skyResult = h("div", { class: "as-sky-result" });
	private live: LiveQuery<"astronomy.sky"> | null = null;

	constructor(host: SkyHost) {
		super(host, "as-sky");
		for (const el of [this.latInput, this.lonInput]) el.addEventListener("change", () => this.request());
		clear(
			this.element,
			h("div", { class: "as-sky-controls" }, "From ", this.observerSelect, " at ", this.latInput, this.lonInput),
			this.skyResult,
		);
	}

	/** Shown: starts following the shown instant. */
	open(): void {
		if (!this.live) this.live = new LiveQuery(this.host.client, "astronomy.sky", (r) => this.show(r));
	}

	/** Hidden: stops following. */
	close(): void {
		this.live?.close();
		this.live = null;
	}

	/** After the bodies or the system changed. */
	refresh(): void {
		this.refreshObservers();
		this.request();
	}

	/** After the shown instant changed. */
	timeChanged(): void {
		this.request();
	}

	protected observerChanged(): void {
		this.request();
	}

	private request(): void {
		const t = this.host.t();
		if (!this.live || this.observer === null || t === null) {
			clear(this.skyResult, this.observer === null ? "No bodies to look from." : "");
			return;
		}
		const place = this.place();
		if (place === "invalid") {
			clear(this.skyResult, "Latitude is from −90 to 90 and longitude from −360 to 360, both in degrees.");
			return;
		}
		this.live.request({ observer: this.observer, t, ...(place ?? {}) });
	}

	private place(): { lat: number; lon: number } | null | "invalid" {
		const read = (el: HTMLInputElement) => (el.value.trim() === "" ? null : Number(el.value.trim().replace(/^−/, "-")));
		const lat = read(this.latInput), lon = read(this.lonInput);
		if (lat === null && lon === null) return null;
		if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 360) return "invalid";
		return { lat, lon };
	}

	private show(r: AstronomySky): void {
		if (!r.bodies) {
			clear(this.skyResult, r.place ? "This body's rotation isn't known, so a place on it can't be placed." : "This body's position can't be computed.");
			return;
		}
		const placed = r.place !== null;
		const head = ["Body", "RA", "Dec", ...(placed ? ["Alt", "Az"] : []), "Lit"];
		clear(
			this.skyResult,
			h(
				"table",
				{ class: "as-sky-table" },
				h("thead", null, h("tr", null, head.map((t) => h("th", null, t)))),
				h(
					"tbody",
					null,
					r.bodies.map((b) =>
						h(
							"tr",
							{ class: placed && b.altitude! < 0 ? "as-below" : "" },
							h("td", null, this.name(b.uuid)),
							h("td", null, showRa(b.ra)),
							h("td", null, showDeg(b.dec)),
							placed ? [h("td", null, showDeg(b.altitude!)), h("td", null, showDeg(b.azimuth!, false))] : null,
							h("td", { title: b.phaseAngle === null ? "" : `Phase angle ${showDeg(b.phaseAngle, false)}` }, b.illuminated === null ? "" : `${Math.round(b.illuminated * 100)} %`),
						),
					),
				),
			),
			r.occultations.map((o) =>
				h("p", { class: "as-occulting" }, `${KIND[o.kind]} now: ${this.name(o.near)} over ${this.name(o.far)} from ${this.name(o.from)}, ${o.type}, ${Math.round(o.coverage * 100)} % covered.`),
			),
		);
	}

}

/** Occultations: eclipses and transits seen from the observer, searched from the shown instant. */
export class OccultationCalculator extends ObserverCalculator {
	readonly id = "occultations";
	readonly label = "Occultations";
	readonly icon = occultationIcon;
	private readonly spanSelect = h("select", { "aria-label": "Search span" }, SPANS.map(([l, n]) => h("option", { value: String(n) }, l)));
	private readonly eclipseResult = h("div", { class: "as-eclipse-result" });
	private search = 0;

	constructor(host: SkyHost) {
		super(host, "as-occultations");
		clear(
			this.element,
			h("p", { class: "hint" }, "Solar and lunar eclipses and transits seen from a body; each goes to its peak."),
			h("div", { class: "as-sky-controls" }, "From ", this.observerSelect),
			h("div", { class: "as-sky-controls" }, "Next ", this.spanSelect, " ", h("button", { type: "button", onclick: () => void this.findEclipses() }, "Search")),
			this.eclipseResult,
		);
	}

	/** After the bodies or the system changed; a search waits for the Search button. */
	refresh(): void {
		this.refreshObservers();
	}

	protected observerChanged(): void {
		this.search++;
		clear(this.eclipseResult);
	}

	private async findEclipses(): Promise<void> {
		const a = this.host.astronomy();
		const t = this.host.t();
		if (!a || this.observer === null || t === null) return;
		const o = a.bodies.find((b) => b.uuid === this.observer);
		const year = yearOf(o, a);
		const from = Math.round(t);
		const to = from + Math.min(200_000 * 86_400, Math.round(Number(this.spanSelect.value) * year));
		const run = ++this.search;
		clear(this.eclipseResult, "Searching…");
		let r: AstronomyEclipses;
		try {
			r = await this.host.client.query("astronomy.eclipses", { observer: this.observer, from, to });
		} catch (e) {
			if (run === this.search) clear(this.eclipseResult, String(e instanceof Error ? e.message : e));
			return;
		}
		if (run !== this.search) return;
		const view = this.host.calendar();
		clear(
			this.eclipseResult,
			r.eclipses.length === 0 ? h("p", null, "None, or the bodies have no radius.") : null,
			h(
				"ul",
				{ class: "as-eclipses" },
				r.eclipses.map((e) =>
					h(
						"li",
						null,
						h("button", { type: "button", class: "link", title: `${showMoment(view, e.start)} to ${showMoment(view, e.end)}`, onclick: () => this.host.setT(e.peak) }, showMoment(view, e.peak)),
						` ${KIND[e.kind]}: ${this.name(e.near)} over ${this.name(e.far)}${e.kind === "lunar" ? ` (from ${this.name(e.from)})` : ""}, ${e.type}, ${Math.round(e.coverage * 100)} %`,
					),
				),
			),
			r.truncated ? h("p", null, `Stopped at ${showMoment(view, r.until)}: too many to list.`) : null,
		);
	}
}

/** A year for the search span, s: the observer's (or for a moon, its planet's), else a Julian year. */
function yearOf(o: BodyInfo | undefined, a: AstronomyInfo): number {
	const link = o?.derived.light ? a.bodies.find((b) => b.uuid === o.given.parent && b.derived.light === o.derived.light && b.uuid !== o.derived.light) : undefined;
	const year = link ?? o;
	const p = year ? valueOf(year.derived, "period") : null;
	return p !== null ? p : 31_557_600;
}
