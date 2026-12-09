// The Body editor: the selected body's given values, as fields only (docs/design/astronomy.md#display).
// Everything known about the body, given or computed, is in the Body viewer.
//
// The draft is local; Save sends one body.edit. While the user types, the draft is solved with the
// rest of the system, so empty fields show what they would become, and the solved draft goes to the
// host's preview so the Body viewer follows, even after the editor closes.
import type { EngineClient } from "@lorebat/client";
import type { AstronomyInfo, BodyDerived, BodyDraft, BodyInfo, BodyKind, BodyWarning, OrbitDraft, Uuid } from "@lorebat/protocol";
import { solve, type BodyRecord } from "@lorebat/engine/orbits";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { button, checkbox, field, select, textInput } from "../form.js";
import { draftOf, isWorld, parseDraft, stable, type Draft } from "./draft.js";
import { KIND_LABELS } from "./derived-table.js";
import { FieldKit } from "./fields.js";
import { worldSections } from "./planet-fields.js";
import { siToText } from "./quantity.js";
import { starSections } from "./star-fields.js";

export { KIND_LABELS, parseDraft, stable };

/** A body's draft solved with the rest of its system. */
export interface BodyPreview {
	given: BodyDraft;
	derived: BodyDerived;
	warnings: BodyWarning[];
}

export interface BodyPanelHost {
	readonly client: EngineClient;
	astronomy(): AstronomyInfo | null;
	selected(): Uuid | null;
	select(id: Uuid | null): void;
	/** The day shown, the epoch of a new orbit. */
	day(): number;
	/** The body's unsaved draft solved, as the user types; null when there is no unsaved change. */
	preview(id: Uuid | null, preview: BodyPreview | null): void;
}

/** A sensible kind and orbit for a new body under `parent`. */
export function childDraft(parent: BodyInfo, siblings: BodyInfo[], day: number): BodyDraft {
	const hasCentre = siblings.some((s) => !s.given.orbit);
	if (parent.given.kind === "system" && !hasCentre) return { name: "New star", kind: "star", parent: parent.uuid, mass: { m: 1, e: 0, unit: "solarMass" } };
	const kind: BodyKind = parent.given.kind === "system" || parent.given.kind === "star" ? "planet" : parent.given.kind === "planet" ? "moon" : "minor";
	const far = siblings.reduce((m, s) => Math.max(m, s.derived.semiMajorAxis ?? 0), 0);
	const orbit: OrbitDraft =
		kind === "planet"
			? { semiMajorAxis: far > 0 ? { m: Math.max(1, Math.round((far * 1.6) / 1.495978707e9)), e: -2, unit: "au" } : { m: 1, e: 0, unit: "au" }, epochDay: day }
			: { semiMajorAxis: far > 0 ? { m: Math.max(1, Math.round((far * 1.6) / 1e6)), e: 3, unit: "km" } : { m: 4, e: 5, unit: "km" }, epochDay: day };
	const name = { planet: "New planet", moon: "New moon", minor: "New body", star: "New star", system: "New system" }[kind];
	// Spread new satellites around their parent, by the golden angle, so they don't start on top of each other.
	const angle = Math.round((siblings.length * 137.5) % 360);
	if (angle !== 0) orbit.meanAnomaly = { m: angle, e: 0 };
	const draft: BodyDraft = { name, kind, parent: parent.uuid, orbit };
	if (kind === "planet") draft.mass = { m: 1, e: 0, unit: "earthMass" };
	if (kind === "moon") draft.mass = { m: 1, e: 22, unit: "kg" };
	return draft;
}

export class BodyPanel {
	readonly element = h("div", { class: "editor as-body-panel" });
	private draft: Draft | null = null;
	private draftOf: Uuid | null = null;
	private stale = false;

	constructor(private readonly host: BodyPanelHost) {
		this.element.addEventListener("focusout", (e) => {
			if (this.stale && !this.element.contains(e.relatedTarget as Node | null)) {
				this.stale = false;
				this.render();
			}
		});
	}

	refresh(): void {
		if (this.element.contains(document.activeElement) && document.activeElement?.matches("input, select, textarea")) {
			this.stale = true;
			return;
		}
		this.render();
	}

	private body(): BodyInfo | null {
		const id = this.host.selected();
		return this.host.astronomy()?.bodies.find((b) => b.uuid === id) ?? null;
	}

	private render(): void {
		const astro = this.host.astronomy();
		const b = this.body();
		if (!astro || !b) this.host.preview(null, null);
		if (!astro) {
			clear(this.element, h("h2", null, "Body"), h("p", { class: "hint" }, "Loading…"));
			return;
		}
		if (!b) {
			clear(this.element, h("h2", null, "Body"), h("p", { class: "hint" }, "Select a body in the list or the orrery to edit it."));
			return;
		}
		if (this.draftOf !== b.uuid || !this.draft) {
			this.draft = draftOf(b);
			this.draftOf = b.uuid;
		}
		const d = this.draft;
		const day = astro.dayLengthMs;
		const message = h("p", { class: "hint validity" });
		const saveBtn = button("Save", () => void this.save(b), { class: "primary" });
		const revertBtn = button("Revert", () => {
			this.draft = null;
			this.render();
		});
		// The draft solved with the rest of the system, or the stored body while it doesn't parse.
		let preview: BodyPreview = { given: b.given, derived: b.derived, warnings: b.warnings };
		const update = () => {
			const r = parseDraft(d, b.given.aliases);
			message.textContent = r.ok ? "" : r.message;
			const changed = r.ok ? stable(r.value) !== stable(b.given) : true;
			saveBtn.disabled = !r.ok || !changed;
			const pending = JSON.stringify(d) !== JSON.stringify(draftOf(b));
			revertBtn.disabled = !pending;
			if (r.ok) {
				const solved = previewOf(astro, b.uuid, r.value);
				if (solved) preview = { given: r.value, ...solved };
			}
			kit.refresh(preview.derived);
			this.host.preview(b.uuid, pending ? preview : null);
		};
		const kit = new FieldKit(b.uuid, day, update);
		const now = () => preview.derived;
		const render = () => this.render();

		const sections: (Node | null)[] = [];
		const parents = astro.bodies.filter((x) => x.system === b.system && x.uuid !== b.uuid && !descendsFrom(astro, x.uuid, b.uuid));
		sections.push(
			h(
				"section",
				null,
				field("Name", textInput(d.name, (v) => {
					d.name = v;
					update();
				}, { "aria-label": "Name" })),
				b.given.kind === "system"
					? null
					: field(
							"Kind",
							select(
								(["star", "planet", "moon", "minor"] as const).map((k) => [k, KIND_LABELS[k]] as [BodyKind, string]),
								d.kind,
								(k) => {
									d.kind = k;
									render();
								},
							),
						),
				b.given.kind === "system"
					? null
					: field(
							"Orbits",
							select(
								parents.map((p) => [p.uuid, `${"  ".repeat(p.depth)}${p.given.name}`] as [string, string]),
								d.parent ?? "",
								(p) => {
									d.parent = p;
									update();
								},
							),
						),
			),
		);
		if (b.given.kind !== "system") {
			if (d.kind === "star") sections.push(...starSections(d, kit));
			else if (isWorld(d.kind)) sections.push(...worldSections(d, kit, now, render));
			sections.push(this.orbitSection(d, kit, now, render), this.spinSection(d, kit, now, render));
		}

		clear(
			this.element,
			h("h2", null, `${KIND_LABELS[b.given.kind]}: ${b.given.name}`),
			sections,
			message,
			h(
				"div",
				{ class: "editor-actions" },
				button("Delete", () => void this.remove(b), { class: "danger" }),
				h("span", { class: "spacer" }),
				revertBtn,
				saveBtn,
			),
			h("div", { class: "cal-list-actions" }, button(b.given.kind === "system" ? "+ Body in this system" : "+ Body orbiting it", () => void this.addChild(b))),
		);
		update();
	}

	private orbitSection(d: Draft, kit: FieldKit, now: () => BodyDerived, render: () => void): HTMLElement {
		const day = kit.dayLengthMs;
		const orbitBox = h(
			"div",
			{ hidden: !d.orbits },
			field(
				"Give",
				kit.radio("size", d.size, [["semiMajorAxis", "Distance"], ["period", "Year"]], (v) => {
					d.size = v;
					const dv = now();
					if (v === "period" && d.period.text === "") d.period.text = siToText(dv.period, d.period.unit, day);
					if (v === "semiMajorAxis" && d.semiMajorAxis.text === "") d.semiMajorAxis.text = siToText(dv.semiMajorAxis, d.semiMajorAxis.unit, day);
					render();
				}),
			),
			d.size === "semiMajorAxis" ? field("Distance", ...kit.qty(d.semiMajorAxis, "length", "Semi-major axis", (v) => v.semiMajorAxis)) : field("Year", ...kit.qty(d.period, "time", "Orbital period", (v) => v.period)),
			field(
				"Give",
				kit.radio("shape", d.shape, [["eccentricity", "Eccentricity"], ["angularMomentum", "Angular momentum"]], (v) => {
					d.shape = v;
					const dv = now();
					if (v === "angularMomentum" && d.orbitMomentum.text === "") d.orbitMomentum.text = siToText(dv.orbitalMomentum, "kgm2s", day);
					if (v === "eccentricity" && d.eccentricity === "" && dv.eccentricity !== null) d.eccentricity = String(Number(dv.eccentricity.toPrecision(6)));
					render();
				}),
			),
			d.shape === "eccentricity"
				? field("Eccentricity", ...kit.num(() => d.eccentricity, (v) => (d.eccentricity = v), "Eccentricity", "0 = circular"))
				: field("Momentum", ...kit.qty(d.orbitMomentum, "angularMomentum", "Orbital angular momentum", (v) => v.orbitalMomentum)),
			field("Inclination", ...kit.num(() => d.inclination, (v) => (d.inclination = v), "Inclination", "°")),
			field("Ascending node", ...kit.num(() => d.ascendingNode, (v) => (d.ascendingNode = v), "Longitude of the ascending node", "°")),
			field("Periapsis", ...kit.num(() => d.periapsisArgument, (v) => (d.periapsisArgument = v), "Argument of periapsis", "°")),
			field("Mean anomaly", ...kit.num(() => d.meanAnomaly, (v) => (d.meanAnomaly = v), "Mean anomaly", "°")),
			field(
				"On day",
				...kit.num(() => d.epochDay, (v) => (d.epochDay = v), "Epoch day"),
				button("Shown day", () => {
					d.epochDay = String(Math.round(this.host.day()));
					render();
				}, { class: "link" }),
			),
		);
		return h(
			"section",
			null,
			h("h3", null, "Orbit"),
			field("Orbits", checkbox(d.orbits, (v) => {
				d.orbits = v;
				orbitBox.hidden = !v;
				kit.changed();
			}), h("span", { class: "hint" }, "its parent; otherwise it sits at the parent's centre")),
			orbitBox,
		);
	}

	private spinSection(d: Draft, kit: FieldKit, now: () => BodyDerived, render: () => void): HTMLElement {
		const day = kit.dayLengthMs;
		const spinBox = h(
			"div",
			{ hidden: !d.rotates },
			field(
				"Give",
				kit.radio("spin", d.spinGiven, [["period", "Sidereal period"], ["solarDay", "Solar day"], ["angularMomentum", "Angular momentum"]], (v) => {
					d.spinGiven = v;
					const dv = now();
					if (v === "angularMomentum" && d.spinMomentum.text === "") d.spinMomentum.text = siToText(dv.spinMomentum, "kgm2s", day);
					if (v === "period" && d.spinPeriod.text === "") d.spinPeriod.text = siToText(dv.rotationPeriod, d.spinPeriod.unit, day);
					if (v === "solarDay" && d.spinSolarDay.text === "") d.spinSolarDay.text = siToText(dv.solarDay, d.spinSolarDay.unit, day);
					render();
				}),
			),
			d.spinGiven === "period"
				? field("Period", ...kit.qty(d.spinPeriod, "time", "Sidereal rotation period", (v) => v.rotationPeriod))
				: d.spinGiven === "solarDay"
					? field("Solar day", ...kit.qty(d.spinSolarDay, "time", "Solar day", (v) => v.solarDay))
					: field("Momentum", ...kit.qty(d.spinMomentum, "angularMomentum", "Spin angular momentum", (v) => v.spinMomentum)),
			field("Retrograde", checkbox(d.retrograde, (v) => {
				d.retrograde = v;
				kit.changed();
			})),
			field("Axial tilt", ...kit.num(() => d.axialTilt, (v) => (d.axialTilt = v), "Axial tilt", "°")),
			field("Tilt direction", ...kit.num(() => d.tiltDirection, (v) => (d.tiltDirection = v), "True anomaly at the northern summer solstice", "° from periapsis")),
			field("Prime meridian", ...kit.num(() => d.primeMeridian, (v) => (d.primeMeridian = v), "Prime meridian's angle from the equinox at the epoch", "°")),
			field("Inertia factor", ...kit.num(() => d.inertiaFactor, (v) => (d.inertiaFactor = v), "Moment of inertia factor", "I / m r², default 0.4")),
		);
		return h(
			"section",
			null,
			h("h3", null, "Rotation"),
			field("Rotates", checkbox(d.rotates, (v) => {
				d.rotates = v;
				spinBox.hidden = !v;
				kit.changed();
			})),
			spinBox,
		);
	}

	private async save(b: BodyInfo): Promise<void> {
		if (!this.draft) return;
		const r = parseDraft(this.draft, b.given.aliases);
		if (!r.ok) return;
		const res = await run(this.host.client, "body.edit", { body: b.uuid, draft: r.value });
		if (res.status === "committed") {
			this.draft = null;
			this.render();
		}
	}

	private async remove(b: BodyInfo): Promise<void> {
		if (b.children.length === 0 && !window.confirm(`Delete ${b.given.name}?`)) return;
		const r = await run(this.host.client, "body.delete", { body: b.uuid });
		if (r.status === "committed") this.host.select(b.given.parent);
	}

	private async addChild(b: BodyInfo): Promise<void> {
		const astro = this.host.astronomy();
		if (!astro) return;
		const siblings = astro.bodies.filter((x) => b.children.includes(x.uuid));
		const r = await run(this.host.client, "body.create", { draft: childDraft(b, siblings, Math.round(this.host.day())) });
		if (r.status === "committed") this.host.select(r.created[0] ?? null);
	}
}

/** A body's draft solved with the rest of its system, for the preview. */
function previewOf(astro: AstronomyInfo, id: Uuid, draft: BodyDraft): { derived: BodyDerived; warnings: BodyWarning[] } | null {
	const records: BodyRecord[] = astro.bodies.map((x) => ({ uuid: x.uuid, ...(x.uuid === id ? draft : x.given) }));
	const solved = solve(records, astro.dayLengthMs).bodies.get(id);
	return solved ? { derived: solved.derived, warnings: solved.warnings } : null;
}

function descendsFrom(astro: AstronomyInfo, id: Uuid, ancestor: Uuid): boolean {
	const byId = new Map(astro.bodies.map((b) => [b.uuid, b]));
	let at = byId.get(id);
	const seen = new Set<Uuid>();
	while (at && !seen.has(at.uuid)) {
		if (at.uuid === ancestor) return true;
		seen.add(at.uuid);
		at = at.given.parent === null ? undefined : byId.get(at.given.parent);
	}
	return false;
}
