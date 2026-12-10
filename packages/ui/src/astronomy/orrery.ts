// The orrery: a top-down SVG view of one body and its neighbourhood, on the shown day
// (docs/design/astronomy.md#display). Drawn whole on each new set of positions.
//
// Distances are mapped radially from the focus, so only shapes centred on it keep their form. Every
// orbit, belt and ring within MAX_RELATION of the focus (relation.ts) is drawn, mapped point by
// point, fainter the less related it is: around the focus they are exact, farther off lopsided.
// The scale fits the focus's own orbit and its satellites'; what lies beyond runs off the edge. The
// habitable zone is drawn only for the focus itself, as a ring around the centre.
import type { AstronomyInfo, AstronomyPositions, BodyInfo, Uuid } from "@lorebat/protocol";
import { valueOf } from "@lorebat/engine/orbits";
import { svg } from "../dom.js";
import { fitScale, project, radial, type ScaleKind } from "./scale.js";
import { showShort } from "./quantity.js";
import { fade, relations } from "./relation.js";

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

const DOT: Record<string, number> = { star: 8, remnant: 4, giant: 5.5, terrestrial: 4.5, minor: 2.5, belt: 0 };
/** Steps around a belt or ring as drawn. */
const BELT_STEPS = 128;

export function renderOrrery(root: SVGSVGElement, ctx: OrreryContext): void {
	const { astro, positions, width, height } = ctx;
	root.setAttribute("viewBox", `${-width / 2} ${-height / 2} ${width} ${height}`);
	root.replaceChildren();
	const byId = new Map(astro.bodies.map((b) => [b.uuid, b]));
	const at = new Map(positions.bodies.map((p) => [p.uuid, p]));
	const focus = byId.get(ctx.focus);
	const centre = at.get(ctx.focus);
	if (!focus || !centre) return;
	const shownBodies = astro.bodies.filter((b) => at.has(b.uuid));
	const related = relations(ctx.focus, shownBodies);
	const parent = focus.given.parent ? byId.get(focus.given.parent) : undefined;
	const parentAt = parent ? at.get(parent.uuid) : undefined;
	const satellites = focus.children.map((c) => byId.get(c)).filter((c): c is BodyInfo => !!c && at.has(c.uuid));
	const rel = (x: number, y: number): [number, number] => [x - centre.x, y - centre.y];

	// Fit the farthest point of the direct satellites' orbits and of the focus's own; with no
	// satellites, the inner tenth goes to the parent's distance.
	let farthest = 0;
	let nearest = Infinity;
	for (const [x, y] of centre.orbit ?? []) farthest = Math.max(farthest, Math.hypot(...rel(x, y)));
	if (parentAt) {
		const d = Math.hypot(...rel(parentAt.x, parentAt.y));
		farthest = Math.max(farthest, d);
		if (d > 0 && satellites.length === 0) nearest = d;
	}
	for (const body of satellites) {
		const p = at.get(body.uuid)!;
		for (const [x, y] of p.orbit ?? [[p.x, p.y]]) farthest = Math.max(farthest, Math.hypot(...rel(x, y)));
		const peri = valueOf(body.derived, "periapsis") ?? valueOf(body.derived, "innerRadius");
		if (peri !== null) nearest = Math.min(nearest, peri);
		const outer = valueOf(body.derived, "outerRadius");
		if (outer !== null) farthest = Math.max(farthest, outer);
	}
	const radius = Math.min(width, height) / 2 - 24;
	const scale = fitScale(ctx.scale, Number.isFinite(nearest) ? nearest : farthest / 10, farthest, radius);
	const toPx = (x: number, y: number) => project(scale, ...rel(x, y));
	const fx = (n: number) => n.toFixed(1);

	// The focus's habitable zone, when it gives light: centred on it, where the mapping is exact.
	const hzInner = valueOf(focus.derived, "habitableZoneInner"), hzOuter = valueOf(focus.derived, "habitableZoneOuter");
	if (hzInner !== null && hzOuter !== null && hzInner <= scale.extent) {
		const r1 = radial(scale, hzInner);
		const r2 = radial(scale, Math.min(hzOuter, scale.extent));
		root.append(svg("circle", { cx: 0, cy: 0, r: (r1 + r2) / 2, class: "as-hz", "stroke-width": Math.max(1, r2 - r1) }, svg("title", null, `Habitable zone of ${focus.given.name}`)));
	}

	// Belts and rings: bands around their parent's centre, each edge mapped point by point.
	for (const body of shownBodies) {
		const r = related.get(body.uuid);
		if (body.given.class !== "belt" || r === undefined) continue;
		const inner = valueOf(body.derived, "innerRadius"), outer = valueOf(body.derived, "outerRadius");
		const p = at.get(body.uuid)!;
		if (inner === null || outer === null) continue;
		const ring = (radius: number, reverse: boolean) => {
			const pts: string[] = [];
			for (let i = 0; i < BELT_STEPS; i++) {
				const a = (2 * Math.PI * (reverse ? BELT_STEPS - i : i)) / BELT_STEPS;
				pts.push(`${i === 0 ? "M" : "L"}${toPx(p.x + radius * Math.cos(a), p.y + radius * Math.sin(a)).map(fx).join(" ")}`);
			}
			return `${pts.join(" ")} Z`;
		};
		const selected = body.uuid === ctx.selected;
		root.append(
			svg(
				"path",
				{ d: `${ring(outer, false)} ${ring(inner, true)}`, class: `as-belt as-${body.given.subtype ?? "belt"}${selected ? " selected" : ""}`, style: selected ? null : `--fade: ${fade(r)}`, onclick: () => ctx.pick(body.uuid) },
				svg("title", null, describe(body)),
			),
		);
	}

	// Orbits, faintest first so the closer ones draw over them. The focus's own is gold when it is
	// the selection (a selected belt or ring centres its parent, whose orbit stays plain).
	const orbits = shownBodies.filter((b) => related.has(b.uuid) && at.get(b.uuid)!.orbit).sort((a, b) => related.get(b.uuid)! - related.get(a.uuid)!);
	for (const body of orbits) {
		const p = at.get(body.uuid)!;
		const r = related.get(body.uuid)!;
		const d = p.orbit!.map(([x, y], i) => `${i === 0 ? "M" : "L"}${toPx(x, y).map(fx).join(" ")}`).join(" ");
		const own = body.uuid === ctx.focus && ctx.focus === ctx.selected;
		const selected = body.uuid === ctx.selected && !own;
		const cls = `as-orbit${own ? " own" : ""}${selected ? " selected" : ""}${body.warnings.length > 0 ? " warn" : ""}`;
		root.append(svg("path", { d, class: cls, style: own || selected ? null : `--fade: ${fade(r)}` }));
	}

	// Dots: every body whose orbit is drawn, the focus, and any body such an orbit goes around.
	const dots = new Map<Uuid, number>([[ctx.focus, 1]]);
	for (const [id, r] of related) {
		const b = byId.get(id)!;
		if (b.given.class === "belt") continue;
		dots.set(id, Math.min(dots.get(id) ?? Infinity, r));
		const c = b.given.parent;
		if (c !== null && at.has(c)) dots.set(c, Math.min(dots.get(c) ?? Infinity, r));
	}
	if (parent && parentAt) dots.set(parent.uuid, Math.min(dots.get(parent.uuid) ?? Infinity, 1));
	const labelled = (id: Uuid, r: number) => r <= 2 || id === ctx.focus || id === parent?.uuid;
	for (const [id, r] of [...dots].sort((a, b) => b[1] - a[1])) {
		const body = byId.get(id)!;
		const p = at.get(id)!;
		// Bodies at their parent's centre are drawn there, slightly apart when they share it.
		const [x, y] = toPx(p.x, p.y);
		const size = (DOT[body.given.class] ?? 3) * (r >= 3 ? 0.75 : 1);
		const g = svg(
			"g",
			{ class: `as-dot as-${body.given.class}${id === ctx.selected ? " selected" : ""}`, style: id === ctx.focus || id === ctx.selected ? null : `--fade: ${fade(r)}`, transform: `translate(${fx(x)} ${fx(y)})`, onclick: () => ctx.pick(id), tabindex: 0 },
			svg("title", null, describe(body)),
			id === ctx.selected ? svg("circle", { r: size + 4, class: "as-ring" }) : null,
			svg("circle", body.derived.color ? { r: size, style: `fill: ${body.derived.color}` } : { r: size }),
			labelled(id, r) ? svg("text", { x: size + 3, y: -size - 2 }, body.given.name) : null,
		);
		root.append(g);
	}
	root.append(
		svg(
			"text",
			{ x: -width / 2 + 8, y: height / 2 - 8, class: "as-scale-label" },
			`${scale.kind === "log" ? "Log scale" : "To scale"} · edge ${showShort(scale.extent, "length")}`,
		),
	);
}
function describe(b: BodyInfo): string {
	const parts = [b.given.name];
	const period = valueOf(b.derived, "period"), a = valueOf(b.derived, "semiMajorAxis");
	if (period !== null) parts.push(`year ${showShort(period, "time")}`);
	if (a !== null) parts.push(`distance ${showShort(a, "length")}`);
	for (const w of b.warnings) parts.push(`⚠ ${w.message}`);
	return parts.join("\n");
}
