// Drawing the timeline's layers: strands, the date column, gridlines and bands.
// Every layer is positioned relative to an anchor instant, so scrolling only moves the layers.
// Instants are SI seconds; an exact point is a line, drawn as a marker at least MARKER_PX tall.
import type { PointGlyph, StrandWindow, Tick, Uuid, WindowCluster, WindowItem } from "@lorebat/protocol";
import { FUTURE, PAST } from "@lorebat/engine/calendar";
import { h } from "../dom.js";
import { MARKER_PX } from "./scale.js";

export interface RenderContext {
	/** y(t) = (t − anchor) × pps, in the layer's pixels. */
	anchor: number;
	pps: number;
	span: { min: number; max: number };
	/** The instants worth drawing; anything beyond is clamped to them. */
	from: number;
	to: number;
	selected: Uuid | null;
}

/** Where an instant is drawn: sentinels sit just outside the span. */
export function shownT(ctx: RenderContext, t: number): number {
	if (t <= PAST) return ctx.span.min - 1;
	if (t >= FUTURE) return ctx.span.max + 1;
	return t;
}

const y = (ctx: RenderContext, t: number) => (t - ctx.anchor) * ctx.pps;
const clampT = (ctx: RenderContext, t: number) => Math.min(ctx.to, Math.max(ctx.from, shownT(ctx, t)));

/** A box from `lo` to `hi`, at least `min` pixels tall, centred when grown. */
function box(ctx: RenderContext, lo: number, hi: number, min: number): { top: number; height: number } {
	let top = y(ctx, clampT(ctx, lo));
	let height = y(ctx, clampT(ctx, hi)) - top;
	if (height < min) {
		top -= (min - height) / 2;
		height = min;
	}
	return { top, height };
}

const MIN_COLUMN_PX = 10;
const MARKER_X = 7;

export interface StrandHandlers {
	item(item: WindowItem): void;
	cluster(cluster: WindowCluster): void;
}

/** Draws one strand into `layer`. Returns how many sub-columns didn't fit. */
export function renderStrand(layer: HTMLElement, win: StrandWindow, ctx: RenderContext, width: number, on: StrandHandlers): number {
	const columns = Math.max(1, win.columns);
	const colW = Math.max(MIN_COLUMN_PX, width / columns);
	const fitting = Math.max(1, Math.floor(width / colW));
	const nodes: HTMLElement[] = [];
	for (const c of win.clusters) {
		if (c.column >= fitting || c.hi < ctx.from || c.lo > ctx.to) continue;
		const b = box(ctx, c.lo, c.hi, MARKER_PX + 6);
		const el = h(
			"button",
			{
				type: "button",
				class: `tl-cluster${ctx.selected && c.events.includes(ctx.selected) ? " contains-selected" : ""}`,
				title: `${c.count} events. Click to show them.`,
				style: `top:${b.top}px;height:${b.height}px;left:${c.column * colW + 1}px;width:${Math.max(MIN_COLUMN_PX, Math.min(colW - 2, 44))}px`,
				onclick: (e: Event) => {
					e.stopPropagation();
					on.cluster(c);
				},
			},
			String(c.count),
		);
		nodes.push(el);
	}
	for (const it of win.items) {
		if (it.column >= fitting || shownT(ctx, it.hi) < ctx.from || shownT(ctx, it.lo) > ctx.to) continue;
		nodes.push(renderItem(it, ctx, colW, on));
	}
	layer.replaceChildren(...nodes);
	return columns - fitting;
}

function renderItem(it: WindowItem, ctx: RenderContext, colW: number, on: StrandHandlers): HTMLElement {
	const b = box(ctx, it.lo, it.hi, MARKER_PX);
	const rel = (t: number) => y(ctx, t) - b.top;
	const parts: HTMLElement[] = [];
	const long = b.height > MARKER_PX + 1;
	if (long || it.end !== null) parts.push(h("div", { class: "tl-line", style: `left:${MARKER_X - 1}px` }));
	const glyph = (g: PointGlyph, edge: "start" | "end") => {
		if (g.kind === "exact") {
			parts.push(h("div", { class: "tl-marker", style: `top:${rel(clampT(ctx, g.t)) - 4}px;left:${MARKER_X - 4}px` }));
		} else if (g.kind === "bounded") {
			const top = rel(clampT(ctx, g.lo));
			const bottom = rel(clampT(ctx, g.hi));
			parts.push(h("div", { class: "tl-range", style: `top:${top}px;height:${Math.max(2, bottom - top)}px;left:${MARKER_X - 4}px` }));
			if (g.mid !== null) parts.push(h("div", { class: "tl-mid", style: `top:${rel(g.mid)}px;left:${MARKER_X - 6}px` }));
			if (g.lo <= PAST) parts.push(h("div", { class: "tl-arrow up", style: `top:0;left:${MARKER_X - 5}px` }));
			if (g.hi >= FUTURE) parts.push(h("div", { class: "tl-arrow down", style: `bottom:0;left:${MARKER_X - 5}px` }));
		} else {
			const up = g.dir === "past";
			// An indeterminate end sits at the item's edge on its own side.
			const atTop = up || (edge === "start" && it.end === null);
			parts.push(h("div", { class: `tl-arrow ${up ? "up" : "down"}`, style: `${atTop ? "top:0" : "bottom:0"};left:${MARKER_X - 5}px` }));
		}
	};
	glyph(it.start, "start");
	if (it.end) glyph(it.end, "end");
	const labelTop = it.start.kind === "exact" ? rel(clampT(ctx, it.start.t)) - 9 : Math.max(0, Math.min(b.height - 18, rel(clampT(ctx, it.lo)) - 2));
	if (colW >= 48) parts.push(h("span", { class: "tl-label", style: `top:${labelTop}px;left:${MARKER_X + 7}px;max-width:${colW - MARKER_X - 10}px` }, it.name));
	return h(
		"div",
		{
			class: `tl-item kind-${it.eventKind}${ctx.selected === it.event ? " selected" : ""}`,
			"data-event": it.event,
			title: it.name,
			style: `top:${b.top}px;height:${b.height}px;left:${it.column * colW}px;width:${colW}px`,
			onclick: (e: Event) => {
				e.stopPropagation();
				on.item(it);
			},
		},
		parts,
	);
}

/** The labels of the date column: calendar ticks or the counter's. */
export function renderAxis(layer: HTMLElement, ticks: Tick[], ctx: RenderContext): void {
	layer.replaceChildren(...ticks.filter((k) => k.t >= ctx.from && k.t <= ctx.to).map((k) => h("div", { class: `tl-tick${k.major ? " major" : ""}`, style: `top:${y(ctx, k.t)}px` }, k.label)));
}

/** Lines across the strands at each tick. */
export function renderGrid(layer: HTMLElement, ticks: Tick[], ctx: RenderContext): void {
	layer.replaceChildren(...ticks.filter((k) => k.t >= ctx.from && k.t <= ctx.to).map((k) => h("div", { class: `tl-grid-line${k.major ? " major" : ""}`, style: `top:${y(ctx, k.t)}px` })));
}

export interface Bands {
	/** The last instant before the calendar's range and the first after it, when in view. */
	before: number | null;
	after: number | null;
	calendarName: string;
	/** The current-moment cursor. */
	current: number | null;
}

/** Shading outside the span and the calendar's range, and the current moment with the future greyed. */
export function renderBands(layer: HTMLElement, b: Bands, ctx: RenderContext): void {
	const nodes: HTMLElement[] = [];
	const band = (cls: string, from: number, to: number, label: string) => {
		const lo = Math.max(from, ctx.from);
		const hi = Math.min(to, ctx.to);
		if (lo > hi) return;
		nodes.push(h("div", { class: `tl-band ${cls}`, style: `top:${y(ctx, lo)}px;height:${y(ctx, hi + 1) - y(ctx, lo)}px` }, label && h("span", null, label)));
	};
	if (b.current !== null) {
		band("future", b.current + 1, ctx.span.max, "");
		const top = y(ctx, Math.min(ctx.to, Math.max(ctx.from, b.current)));
		if (b.current >= ctx.from && b.current <= ctx.to) nodes.push(h("div", { class: "tl-cursor", style: `top:${top}px`, title: "Current moment" }));
	}
	if (b.before !== null) band("outside", -Infinity, b.before, `before ${b.calendarName}`);
	if (b.after !== null) band("outside", b.after, Infinity, `after ${b.calendarName}`);
	band("beyond", -Infinity, ctx.span.min - 1, "Past");
	band("beyond", ctx.span.max + 1, Infinity, "Future");
	layer.replaceChildren(...nodes);
}
