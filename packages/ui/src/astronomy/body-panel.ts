// The Body editor: the selected body's given values, as fields only (docs/astronomy/view.md).
// Everything known about the body, given or computed, is in the Body viewer.
//
// The draft is local; Save sends one body.edit. While the user types, the draft is solved with the
// rest of the system, so empty fields show what they would become, and the solved draft goes to the
// host's preview so the Body viewer follows, even after the editor closes.
import type { EngineClient } from "@lorebat/client";
import type { AstronomyInfo, BodyClass, BodyDerived, BodyDraft, BodyInfo, BodySubtype, BodyWarning, FormationOrigin, Uuid } from "@lorebat/protocol";
import { CLASS_LABELS, CLASS_SUBTYPES, SUBTYPE_LABELS, solve, template, typeLabel, valueOf, type BodyRecord } from "@lorebat/engine/orbits";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { button, checkbox, field, select, textInput } from "../ui/form.js";
import { loading, empty } from "../ui/message.js";
import { bodyIcon } from "../icons.js";
import type { Utility, UtilityAction, UtilityMode, UtilityPart, UtilityRemove, UtilityState } from "../utility/utility.js";
import { classSections } from "./class-fields.js";
import { changeClass, draftOf, parseDraft, stable, type Draft } from "./draft.js";
import { helpLabel } from "./field-help.js";
import { FieldKit } from "./fields.js";
import { StaleGuard } from "../utility/stale.js";

export { parseDraft, stable };

/** A body's draft solved with the rest of its system. */
export interface BodyPreview {
	given: BodyDraft;
	derived: BodyDerived;
	warnings: BodyWarning[];
	/** Other bodies whose orbits the change moves. */
	moved: Uuid[];
}

export interface BodyPanelHost {
	readonly client: EngineClient;
	astronomy(): AstronomyInfo | null;
	selected(): Uuid | null;
	select(id: Uuid | null): void;
	/** The instant shown, the epoch of a new orbit. */
	t(): number;
	/** The body's unsaved draft solved, as the user types; null when there is no unsaved change. */
	preview(id: Uuid | null, preview: BodyPreview | null): void;
}

/** A new body under `parent`, from the template its parent suggests, placed beyond its siblings. */
export function childDraft(parent: BodyInfo, siblings: BodyInfo[], t: number): BodyDraft {
	const luminous = parent.given.class === "star" || parent.given.class === "remnant";
	const name = luminous ? "New planet" : parent.given.class === "minor" ? "New moonlet" : "New moon";
	const fields = template(luminous ? "earth" : parent.given.class === "minor" ? "smallMoon" : "moon");
	const far = siblings.reduce((m, s) => Math.max(m, valueOf(s.derived, "semiMajorAxis") ?? valueOf(s.derived, "outerRadius") ?? 0), 0);
	const orbit = { ...fields.orbit };
	delete orbit.inclination;
	if (far > 0) orbit.semiMajorAxis = luminous ? { m: Math.max(1, Math.round((far * 1.6) / 1.495978707e9)), e: -2, unit: "au" } : { m: Math.max(1, Math.round((far * 1.6) / 1e6)), e: 3, unit: "km" };
	orbit.epoch = t;
	// Spread new satellites around their parent, by the golden angle, so they don't start on top of each other.
	const angle = Math.round((siblings.length * 137.5) % 360);
	if (angle !== 0) orbit.meanAnomaly = { m: angle, e: 0 };
	return { name, parent: parent.uuid, ...fields, orbit } as BodyDraft;
}

/** A new system: a Sun-like star at its center. */
export function systemDraft(): BodyDraft {
	// The central body's equator is the reference plane, so it has no tilt.
	const fields = template("sun");
	const spin = { ...fields.spin };
	delete spin.axialTilt;
	return { name: "New star", parent: null, ...fields, spin, age: { m: 46, e: -1, unit: "gigayear" } } as BodyDraft;
}

const ORIGINS: [FormationOrigin | "", string][] = [["", "Native"], ["captured", "Captured"], ["impact", "Impact"], ["accreted", "Accreted"], ["artificial", "Artificial"]];

/** The Body inspector: the viewer is its View part, this editor its Edit part. */
export class BodyPanel implements Utility {
	readonly id = "body";
	readonly label = "Body";
	readonly kind = "inspector" as const;
	readonly commit = "draft" as const;
	readonly defaultTab = "view" as const;
	readonly icon = bodyIcon;
	readonly element = h("div", { class: "as-body-panel" });
	readonly edit: UtilityPart = this;
	private draft: Draft | null = null;
	private draftOf: Uuid | null = null;
	private readonly guard: StaleGuard;
	private notify: () => void = () => undefined;
	private current: UtilityState = { dirty: false, valid: true };

	constructor(
		private readonly host: BodyPanelHost,
		readonly view: UtilityPart,
	) {
		this.guard = new StaleGuard(this.element, () => this.render());
	}

	bind(update: () => void): void {
		this.notify = update;
	}

	refresh(): void {
		this.guard.request();
	}

	state(): UtilityState {
		return this.current;
	}

	subject(mode: UtilityMode): string | null {
		const b = this.body();
		// The View part's sheet has its own heading.
		return mode === "edit" && b ? `${typeLabel(b.given.class, b.given.subtype)}: ${b.given.name}` : null;
	}

	actions(mode: UtilityMode): UtilityAction[] {
		const b = this.body();
		if (mode !== "edit" || !b || b.given.class === "belt") return [];
		return [{ label: "Add orbiting body", run: () => this.addChild(b) }];
	}

	remove(): UtilityRemove | null {
		const b = this.body();
		if (!b) return null;
		return { label: "Delete", confirm: b.children.length === 0 ? `Delete ${b.given.name}?` : null, run: () => this.deleteBody(b) };
	}

	revert(): void {
		this.draft = null;
		this.render();
	}

	async save(): Promise<boolean> {
		const b = this.body();
		return b ? this.saveBody(b) : false;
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
			clear(this.element, loading());
			return;
		}
		if (!b) {
			clear(this.element, empty("Select a body in the list or the orrery to edit it."));
			return;
		}
		if (this.draftOf !== b.uuid || !this.draft) {
			this.draft = draftOf(b);
			this.draftOf = b.uuid;
		}
		const d = this.draft;
		const message = h("p", { class: "hint validity" });
		const moved = h("p", { class: "hint as-moved" });
		// The draft solved with the rest of the system, or the stored body while it doesn't parse.
		let preview: BodyPreview = { given: b.given, derived: b.derived, warnings: b.warnings, moved: [] };
		const update = () => {
			const r = parseDraft(d, b.given.aliases);
			message.textContent = r.ok ? "" : r.message;
			const changed = r.ok ? stable(r.value) !== stable(b.given) : true;
			const pending = JSON.stringify(d) !== JSON.stringify(draftOf(b));
			this.current = { dirty: pending || (r.ok && changed), valid: r.ok, message: r.ok ? "" : r.message };
			if (r.ok) {
				const solved = previewOf(astro, b.uuid, r.value);
				if (solved) preview = { given: r.value, ...solved };
			}
			moved.textContent = pending && preview.moved.length > 0 ? `This moves ${preview.moved.length === 1 ? "the orbit" : `${preview.moved.length} orbits`} of ${namesOf(astro, preview.moved)}.` : "";
			kit.refresh(preview.derived);
			this.host.preview(b.uuid, pending ? preview : null);
			this.notify();
		};
		const render = () => this.render();
		const kit = new FieldKit(b.uuid, d, update, render);

		const central = d.parent === null;
		const parents = astro.bodies.filter((x) => x.system === b.system && x.uuid !== b.uuid && x.given.class !== "belt" && !descendsFrom(astro, x.uuid, b.uuid));
		const identity = h(
			"section",
			null,
			field(helpLabel("name"), textInput(d.name, (v) => {
				d.name = v;
				update();
			}, { "aria-label": "Name" })),
			field(
				helpLabel("class"),
				select(
					(Object.keys(CLASS_LABELS) as BodyClass[]).filter((c) => !(central && c === "belt")).map((c) => [c, CLASS_LABELS[c]] as [BodyClass, string]),
					d.class,
					(c) => {
						this.draft = changeClass(d, c);
						render();
					},
				),
			),
			CLASS_SUBTYPES[d.class].length > 0
				? field(
						helpLabel("subtype"),
						select(
							CLASS_SUBTYPES[d.class].map((t) => [t, SUBTYPE_LABELS[t]] as [BodySubtype, string]),
							d.subtype || CLASS_SUBTYPES[d.class][0]!,
							(t) => {
								this.draft = changeClass(d, d.class, t);
								render();
							},
						),
					)
				: null,
			central
				? field(helpLabel("parent"), h("span", { class: "hint" }, "Nothing"))
				: field(
						helpLabel("parent"),
						select(
							parents.map((p) => [p.uuid, `${"  ".repeat(p.depth)}${p.given.name}`] as [string, string]),
							d.parent ?? "",
							(p) => {
								d.parent = p;
								update();
							},
						),
					),
			field(helpLabel("origin"), select(ORIGINS, d.origin === "native" ? "" : d.origin, (v) => {
				d.origin = v;
				update();
			})),
			field(helpLabel("handwave"), checkbox(d.handwave, (v) => {
				d.handwave = v;
				update();
			}), h("span", { class: "hint" }, "ignore warnings")),
		);

		clear(
			this.element,
			moved,
			message,
			this.offers(b),
			identity,
			classSections(d, kit),
		);
		update();
	}

	/** One-click fixes the warnings suggest: an ended star to its remnant, a torn-up body to a ring. */
	private offers(b: BodyInfo): HTMLElement | null {
		const codes = new Set(b.warnings.map((w) => w.code));
		const out: HTMLElement[] = [];
		if (codes.has("starEnded") && b.derived.remnantFate) {
			const fate = b.derived.remnantFate;
			out.push(button(`Make it a ${SUBTYPE_LABELS[fate].toLowerCase()}`, () => void run(this.host.client, "body.convert", { body: b.uuid, to: fate })));
		}
		if (codes.has("insideRoche")) out.push(button("Make it a ring", () => void run(this.host.client, "body.convert", { body: b.uuid, to: "ring" })));
		return out.length > 0 ? h("div", { class: "as-offers" }, out) : null;
	}

	private async saveBody(b: BodyInfo): Promise<boolean> {
		if (!this.draft) return false;
		const r = parseDraft(this.draft, b.given.aliases);
		if (!r.ok) return false;
		const res = await run(this.host.client, "body.edit", { body: b.uuid, draft: r.value });
		if (res.status === "committed") {
			this.draft = null;
			this.render();
		}
		return res.status === "committed";
	}

	private async deleteBody(b: BodyInfo): Promise<void> {
		const r = await run(this.host.client, "body.delete", { body: b.uuid });
		if (r.status === "committed") this.host.select(b.given.parent);
	}

	private async addChild(b: BodyInfo): Promise<void> {
		const astro = this.host.astronomy();
		if (!astro) return;
		const siblings = astro.bodies.filter((x) => b.children.includes(x.uuid));
		const r = await run(this.host.client, "body.create", { draft: childDraft(b, siblings, Math.round(this.host.t())) });
		if (r.status === "committed") this.host.select(r.created[0] ?? null);
	}
}

/** A body's draft solved with the rest of its system, for the preview, and the other orbits it moves. */
function previewOf(astro: AstronomyInfo, id: Uuid, draft: BodyDraft): Omit<BodyPreview, "given"> | null {
	const records: BodyRecord[] = astro.bodies.map((x) => ({ uuid: x.uuid, ...(x.uuid === id ? draft : x.given) }));
	const s = solve(records);
	const solved = s.bodies.get(id);
	if (!solved) return null;
	const moved: Uuid[] = [];
	for (const x of astro.bodies) {
		if (x.uuid === id) continue;
		const before = valueOf(x.derived, "semiMajorAxis"), after = valueOf(s.bodies.get(x.uuid)!.derived, "semiMajorAxis");
		const pb = valueOf(x.derived, "period"), pa = valueOf(s.bodies.get(x.uuid)!.derived, "period");
		const differs = (u: number | null, v: number | null) => (u === null) !== (v === null) || (u !== null && v !== null && Math.abs(u - v) > 1e-9 * Math.abs(u));
		if (differs(before, after) || differs(pb, pa)) moved.push(x.uuid);
	}
	return { derived: solved.derived, warnings: solved.warnings, moved };
}

function namesOf(astro: AstronomyInfo, ids: Uuid[]): string {
	const names = ids.map((id) => astro.bodies.find((b) => b.uuid === id)?.given.name ?? "?");
	return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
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