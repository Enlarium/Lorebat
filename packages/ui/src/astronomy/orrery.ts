// The orrery: a top-down SVG view of one body and what orbits it, on the shown day
// (docs/design/astronomy.md#display). Drawn whole on each new set of positions.
//
// Distances are mapped radially from the focus, so only shapes centred on it keep their form: orbit
// lines are drawn for the focus's own satellites only, and each habitable zone is a ring centred on
// the body whose light makes it.
import type { AstronomyInfo, AstronomyPositions, BodyInfo, Uuid } from "@lorebat/protocol";
import { svg } from "../dom.js";
import { fitScale, project, radial, type ScaleKind } from "./scale.js";
import { showShort } from "./quantity.js";

export interface OrreryContext {
	astro: AstronomyInfo;
	positions: AstronomyPositions;
	/** The body at the centre. */
	focus: Uuid;
	selected: Uuid | null;
	scale: ScaleKind;
	width: number;
	height: number;
	pick(id: Uuid): void;
}

const DOT: Record<string, number> = { system: 3, star: 8, planet: 5, moon: 3.5, minor: 2.5 };
/** How many levels below the focus are drawn. */
const LEVELS = 2;

export function renderOrrery(root: SVGSVGElement, ctx: OrreryContext): void {
	const { astro, positions, width, height } = ctx;
	root.setAttribute("viewBox", `${-width / 2} ${-height / 2} ${width} ${height}`);
	root.replaceChildren();
	const byId = new Map(astro.bodies.map((b) => [b.uuid, b]));
	const at = new Map(positions.bodies.map((p) => [p.uuid, p]));
	const focus = byId.get(ctx.focus);
	const centre = at.get(ctx.focus);
	if (!focus || !centre) return;

	// The focus, and its satellites a few levels down.
	const shown: { body: BodyInfo; level: number }[] = [{ body: focus, level: 0 }];
	for (let i = 0; i < shown.length; i++) {
		const { body, level } = shown[i]!;
		if (level >= LEVELS) continue;
		for (const c of body.children) {
			const child = byId.get(c);
			if (child && at.has(c)) shown.push({ body: child, level: level + 1 });
		}
	}
	const rel = (x: number, y: number): [number, number] => [x - centre.x, y - centre.y];

	// Fit the farthest point of the direct satellites' orbits.
	let farthest = 0;
	let nearest = Infinity;
	for (const { body, level } of shown) {
		if (level !== 1) continue;
		const p = at.get(body.uuid)!;
		for (const [x, y] of p.orbit ?? [[p.x, p.y]]) farthest = Math.max(farthest, Math.hypot(...rel(x, y)));
		if (body.derived.periapsis !== null) nearest = Math.min(nearest, body.derived.periapsis);
	}
	const radius = Math.min(width, height) / 2 - 24;
	const scale = fitScale(ctx.scale, Number.isFinite(nearest) ? nearest : farthest / 10, farthest, radius);
	const toPx = (x: number, y: number) => project(scale, ...rel(x, y));

	// Each shown light's habitable zone, centred on it.
	for (const { body, level } of shown) {
		const hz = body.derived.habitableZone;
		if (!hz || level > 1 || hz.inner > scale.extent) continue;
		const p = at.get(body.uuid)!;
		const [cx, cy] = toPx(p.x, p.y);
		const r1 = radial(scale, hz.inner);
		const r2 = radial(scale, Math.min(hz.outer, scale.extent));
		root.append(
			svg("circle", { cx: cx.toFixed(1), cy: cy.toFixed(1), r: (r1 + r2) / 2, class: "as-hz", "stroke-width": Math.max(1, r2 - r1) }, svg("title", null, `Habitable zone of ${body.given.name}`)),
		);
	}

	// Orbits of the focus's own satellites: a satellite's satellites circle a point off the centre.
	for (const { body, level } of shown) {
		const p = at.get(body.uuid)!;
		if (!p.orbit || level !== 1) continue;
		const d = p.orbit.map(([x, y], i) => `${i === 0 ? "M" : "L"}${toPx(x, y).map((n) => n.toFixed(1)).join(" ")}`).join(" ");
		root.append(svg("path", { d, class: `as-orbit${body.uuid === ctx.selected ? " selected" : ""}${body.warnings.length > 0 ? " warn" : ""}` }));
	}
	for (const { body, level } of shown) {
		const p = at.get(body.uuid)!;
		// Bodies at their parent's centre are drawn there, slightly apart when they share it.
		const [x, y] = toPx(p.x, p.y);
		const r = (DOT[body.given.kind] ?? 3) * (level === 2 ? 0.75 : 1);
		const g = svg(
			"g",
			{ class: `as-dot as-${body.given.kind}${body.uuid === ctx.selected ? " selected" : ""}`, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, onclick: () => ctx.pick(body.uuid), tabindex: 0 },
			svg("title", null, describe(body, astro)),
			body.uuid === ctx.selected ? svg("circle", { r: r + 4, class: "as-ring" }) : null,
			svg("circle", body.derived.star?.color ? { r, style: `fill: ${body.derived.star.color}` } : { r }),
			level < 2 && body.given.kind !== "system" ? svg("text", { x: r + 3, y: -r - 2 }, body.given.name) : null,
		);
		root.append(g);
	}
	root.append(
		svg(
			"text",
			{ x: -width / 2 + 8, y: height / 2 - 8, class: "as-scale-label" },
			`${scale.kind === "log" ? "Log scale" : "To scale"} · edge ${showShort(scale.extent, "length", astro.dayLengthMs)}`,
		),
	);
}

function describe(b: BodyInfo, astro: AstronomyInfo): string {
	const parts = [b.given.name];
	if (b.derived.period !== null) parts.push(`year ${showShort(b.derived.period, "time", astro.dayLengthMs)}`);
	if (b.derived.semiMajorAxis !== null) parts.push(`distance ${showShort(b.derived.semiMajorAxis, "length", astro.dayLengthMs)}`);
	for (const w of b.warnings) parts.push(`⚠ ${w.message}`);
	return parts.join("\n");
}
