// The 3D view: docs/design/astronomy.md#display.
//
// Every body of the shown system where it is on the shown day, around a focus body at the origin.
// The scene is the system's frame (z up, the reference plane flat) moved to the focus and mapped
// by space-scale, so float32 never sees astronomical distances and every body keeps its direction
// from the focus. Bodies are drawn at a size on screen (or their true size, when that is larger),
// oriented by their pole and turned by their rotation. Rendering happens on demand: on a new set
// of positions, a camera move or a resize. Loaded only when the 3D view is first chosen.
//
// The mapping is radial from the focus, so only shapes centred on it keep their form. Every orbit,
// belt and ring within MAX_RELATION of the focus (relation.ts) is drawn, mapped point by point and
// fainter the less related it is: exact around the focus, lopsided farther off. The habitable zone
// is drawn only for the focus itself.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import type { AstronomyInfo, AstronomyPosition, AstronomyPositions, BodyInfo, Uuid } from "@lorebat/protocol";
import { valueOf } from "@lorebat/engine/orbits";
import type { OrreryScale, ScaleKind } from "./scale.js";
import { fitSpace, sizeAt, toScene, type V3 } from "./space-scale.js";
import { fade, relations } from "./relation.js";

export type SizeKind = "enlarged" | "true";

export interface SpaceContext {
	astro: AstronomyInfo;
	positions: AstronomyPositions;
	/** The body at the origin. */
	focus: Uuid;
	selected: Uuid | null;
	scale: ScaleKind;
	sizes: SizeKind;
	pick(id: Uuid): void;
}

/** Pixels of radius on screen, by kind, as the orrery's dots. */
const DOT: Record<string, number> = { star: 8, remnant: 4, giant: 5.5, terrestrial: 4.5, minor: 2.5 };
const BODY_COLOR: Record<string, number> = { giant: 0xc8a878, terrestrial: 0x8fa8c8, minor: 0x9a8f80, blackHole: 0x050505 };
const BELT = 0x9a8f80;
const ORBIT = 0x5d6b88;
const ORBIT_SELECTED = 0xe0a030;
const ORBIT_WARN = 0xc0604a;
const HZ = 0x3fa060;
const PICK_PX = 12;
/** A warned orbit's dashes and gaps, px on screen at any distance (as the orrery's 4 3). */
const DASH_PX = 4;
const GAP_PX = 3;

interface Shown {
	info: BodyInfo;
	/** Placed at the body's position; holds the oriented body and the label. */
	group: THREE.Group;
	/** Oriented by the body's equatorial axes, scaled each frame to its size on screen. */
	oriented: THREE.Group;
	/** Turned about the pole by the rotation angle. */
	spin: THREE.Group;
	sphere: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>;
	label: CSS2DObject;
	orbit: THREE.Line | null;
	light: THREE.PointLight | null;
	/** Metres from the focus, for the true size. */
	distance: number;
}

export class SpaceView {
	readonly element: HTMLElement;
	private readonly renderer: THREE.WebGLRenderer;
	private readonly labels = new CSS2DRenderer();
	private readonly scene = new THREE.Scene();
	private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.001, 1e5);
	private readonly controls: OrbitControls;
	private readonly shown = new Map<Uuid, Shown>();
	private readonly geometry = {
		sphere: new THREE.SphereGeometry(1, 32, 16),
		equator: circle(1.3, 64),
		meridian: halfCircle(1.02, 32),
		pole: new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -1.7), new THREE.Vector3(0, 0, 1.7)]),
	};
	private readonly lineMaterial = {
		equator: new THREE.LineBasicMaterial({ color: 0x7f8fb0, transparent: true, opacity: 0.7 }),
		meridian: new THREE.LineBasicMaterial({ color: 0xe0e6f0 }),
		pole: new THREE.LineBasicMaterial({ color: 0xc8d0e0 }),
	};
	/** Habitable zone, belts and rings. */
	private bands: THREE.Mesh[] = [];
	private ctx: SpaceContext | null = null;
	private scale: OrreryScale | null = null;
	/** What the camera was last fitted to: a new focus or scale refits it. */
	private fitted = "";
	private width = 1;
	private height = 1;
	private pending = 0;
	private down: { x: number; y: number } | null = null;

	constructor() {
		this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
		this.renderer.setPixelRatio(window.devicePixelRatio);
		this.renderer.domElement.classList.add("as-space-canvas");
		this.labels.domElement.classList.add("as-space-labels");
		this.element = document.createElement("div");
		this.element.className = "as-space";
		this.element.append(this.renderer.domElement, this.labels.domElement);

		this.camera.up.set(0, 0, 1);
		this.camera.position.set(0, -160, 110);
		this.controls = new OrbitControls(this.camera, this.renderer.domElement);
		this.controls.target.set(0, 0, 0);
		this.controls.addEventListener("change", () => this.render());
		this.scene.add(new THREE.AmbientLight(0xffffff, 0.18));

		const canvas = this.renderer.domElement;
		canvas.addEventListener("pointerdown", (e) => (this.down = { x: e.clientX, y: e.clientY }));
		canvas.addEventListener("pointerup", (e) => {
			const d = this.down;
			this.down = null;
			if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) this.pickAt(e.clientX, e.clientY);
		});
	}

	resize(width: number, height: number): void {
		if (width === this.width && height === this.height) return;
		this.width = Math.max(1, width);
		this.height = Math.max(1, height);
		this.renderer.setSize(this.width, this.height);
		this.labels.setSize(this.width, this.height);
		this.camera.aspect = this.width / this.height;
		this.camera.updateProjectionMatrix();
		this.render();
	}

	update(ctx: SpaceContext): void {
		this.ctx = ctx;
		const byId = new Map(ctx.astro.bodies.map((b) => [b.uuid, b]));
		const at = new Map(ctx.positions.bodies.map((p) => [p.uuid, p]));
		const centre = at.get(ctx.focus);
		const focus = byId.get(ctx.focus);
		if (!centre || !focus) {
			this.clear();
			return;
		}
		const rel = (x: number, y: number, z: number): V3 => [x - centre.x, y - centre.y, z - centre.z];
		/** The orbits drawn, by how related each is to the focus. */
		const related = relations(ctx.focus, ctx.astro.bodies.filter((b) => at.has(b.uuid)));
		/** The orbits fitted: the focus's own, around its parent, and its satellites'. */
		const orbiting = new Set([ctx.focus, ...focus.children]);

		// Fit every body and the drawn orbits; the inner tenth goes to what is nearest the focus.
		let farthest = 0;
		let nearest = Infinity;
		for (const p of ctx.positions.bodies) {
			const d = Math.hypot(...rel(p.x, p.y, p.z));
			farthest = Math.max(farthest, d);
			if (p.uuid !== ctx.focus && d > 0 && byId.get(p.uuid)?.given.class !== "belt") nearest = Math.min(nearest, d);
			if (orbiting.has(p.uuid)) for (const q of p.orbit ?? []) farthest = Math.max(farthest, Math.hypot(...rel(...q)));
		}
		for (const c of focus.children) {
			const child = byId.get(c);
			const per = child ? (valueOf(child.derived, "periapsis") ?? valueOf(child.derived, "innerRadius")) : null;
			if (per !== null && per > 0) nearest = Math.min(nearest, per);
			const outer = child ? valueOf(child.derived, "outerRadius") : null;
			if (outer !== null) farthest = Math.max(farthest, outer);
		}
		const scale = fitSpace(ctx.scale, Number.isFinite(nearest) ? nearest : farthest / 10, farthest);
		this.scale = scale;
		const map = (p: V3) => new THREE.Vector3(...toScene(scale, p));

		const seen = new Set<Uuid>();
		for (const p of ctx.positions.bodies) {
			const info = byId.get(p.uuid);
			if (!info || info.given.class === "belt") continue;
			seen.add(p.uuid);
			const s = this.shown.get(p.uuid) ?? this.add(info);
			s.info = info;
			const r = rel(p.x, p.y, p.z);
			s.distance = Math.hypot(...r);
			s.group.position.copy(map(r));
			orient(s, p);
			this.drawOrbit(s, related.has(p.uuid) ? p : null, related.get(p.uuid) ?? 1, rel, map, ctx);
			const el = s.label.element;
			el.textContent = info.given.name;
			el.className = `as-space-label as-${info.given.class}${p.uuid === ctx.selected ? " selected" : ""}`;
			el.title = info.warnings.map((w) => `⚠ ${w.message}`).join("\n");
			s.label.visible = labelled(info, focus, byId);
		}
		for (const [id, s] of this.shown) if (!seen.has(id)) this.remove(id, s);
		this.drawBands(ctx, byId, related, rel, map);

		const key = `${ctx.focus} ${ctx.scale}`;
		if (key !== this.fitted) {
			this.fitted = key;
			this.fitCamera(focus, byId, at, rel, map);
		}
		this.render();
	}

	dispose(): void {
		cancelAnimationFrame(this.pending);
		this.clear();
		this.controls.dispose();
		for (const g of Object.values(this.geometry)) g.dispose();
		for (const m of Object.values(this.lineMaterial)) m.dispose();
		this.renderer.dispose();
		this.element.remove();
	}

	// -----------------------------------------------------------------------

	private add(info: BodyInfo): Shown {
		const star = info.given.class === "star" || (info.given.class === "remnant" && info.given.subtype !== "blackHole") || info.given.subtype === "brownDwarf";
		const color = info.derived.color;
		const material = star
			? new THREE.MeshBasicMaterial({ color: new THREE.Color(color ?? "#fff4e0") })
			: new THREE.MeshStandardMaterial({ color: BODY_COLOR[info.given.subtype ?? ""] ?? BODY_COLOR[info.given.class] ?? 0xa0a0a0, roughness: 0.9, metalness: 0 });
		const sphere = new THREE.Mesh(this.geometry.sphere, material);
		const spin = new THREE.Group();
		spin.add(new THREE.Line(this.geometry.meridian, this.lineMaterial.meridian));
		const oriented = new THREE.Group();
		oriented.add(sphere, spin);
		if (!star) oriented.add(new THREE.LineLoop(this.geometry.equator, this.lineMaterial.equator), new THREE.Line(this.geometry.pole, this.lineMaterial.pole));
		const el = document.createElement("div");
		el.addEventListener("click", () => this.ctx?.pick(info.uuid));
		const label = new CSS2DObject(el);
		label.center.set(-0.08, 1.1);
		const group = new THREE.Group();
		group.add(oriented, label);
		let light: THREE.PointLight | null = null;
		if (star) {
			light = new THREE.PointLight(new THREE.Color(color ?? "#ffffff"), 2.6, 0, 0);
			group.add(light);
		}
		this.scene.add(group);
		const s: Shown = { info, group, oriented, spin, sphere, label, orbit: null, light, distance: 0 };
		this.shown.set(info.uuid, s);
		return s;
	}

	private remove(id: Uuid, s: Shown): void {
		this.scene.remove(s.group);
		s.label.element.remove();
		s.sphere.material.dispose();
		s.light?.dispose();
		if (s.orbit) {
			this.scene.remove(s.orbit);
			s.orbit.geometry.dispose();
			(s.orbit.material as THREE.Material).dispose();
		}
		this.shown.delete(id);
	}

	private clear(): void {
		for (const [id, s] of this.shown) this.remove(id, s);
		this.clearBands();
		this.render();
	}

	private clearBands(): void {
		for (const m of this.bands) {
			this.scene.remove(m);
			m.geometry.dispose();
			(m.material as THREE.Material).dispose();
		}
		this.bands = [];
	}

	/** The body's orbit line, faded by its relation `r` to the focus, or none when `p` is null (too far off to draw). */
	private drawOrbit(s: Shown, p: AstronomyPosition | null, r: number, rel: (x: number, y: number, z: number) => V3, map: (p: V3) => THREE.Vector3, ctx: SpaceContext): void {
		if (!p?.orbit) {
			if (s.orbit) {
				this.scene.remove(s.orbit);
				s.orbit.geometry.dispose();
				(s.orbit.material as THREE.Material).dispose();
				s.orbit = null;
			}
			return;
		}
		const points = p.orbit.map((q) => map(rel(...q)));
		const warn = s.info.warnings.length > 0;
		// Gold for the selection; a selected belt or ring centres its parent, whose orbit stays plain.
		const selected = p.uuid === ctx.selected;
		const color = selected ? ORBIT_SELECTED : warn ? ORBIT_WARN : ORBIT;
		const opacity = selected ? 1 : fade(r);
		if (!s.orbit) {
			const material = warn ? new THREE.LineDashedMaterial({ color, dashSize: DASH_PX, gapSize: GAP_PX }) : new THREE.LineBasicMaterial({ color });
			s.orbit = new THREE.Line(new THREE.BufferGeometry(), material);
			this.scene.add(s.orbit);
		}
		const material = s.orbit.material as THREE.LineBasicMaterial;
		if (warn !== material instanceof THREE.LineDashedMaterial) {
			material.dispose();
			s.orbit.material = warn ? new THREE.LineDashedMaterial({ color, dashSize: DASH_PX, gapSize: GAP_PX }) : new THREE.LineBasicMaterial({ color });
		}
		const m = s.orbit.material as THREE.LineBasicMaterial;
		m.color.setHex(color);
		m.transparent = opacity < 1;
		m.opacity = opacity;
		m.depthWrite = opacity >= 1;
		m.needsUpdate = true;
		s.orbit.renderOrder = selected ? 1 : 0;
		s.orbit.geometry.setFromPoints(points);
		s.orbit.geometry.computeBoundingSphere();
	}

	/**
	 * The focus's habitable zone, when it gives light, and every belt and ring near enough to draw
	 * (faded by relation, as orbits are): bands parallel to the
	 * reference plane, centred on their body, built in metres and mapped point by point like the
	 * orbits, so each lines up with the bodies in it. Exact around the focus; elsewhere lopsided as
	 * the orbits are. A habitable zone is a property of its light rather than a place things are, so
	 * only the focus's is drawn.
	 */
	private drawBands(ctx: SpaceContext, byId: Map<Uuid, BodyInfo>, related: Map<Uuid, number>, rel: (x: number, y: number, z: number) => V3, map: (p: V3) => THREE.Vector3): void {
		this.clearBands();
		const bands: { at: V3; inner: number; outer: number; color: number; opacity: number; belt?: Uuid }[] = [];
		for (const p of ctx.positions.bodies) {
			const b = byId.get(p.uuid);
			if (!b) continue;
			const v = (id: Parameters<typeof valueOf>[1]) => valueOf(b.derived, id);
			const inner = v("habitableZoneInner"), outer = v("habitableZoneOuter");
			if (p.uuid === ctx.focus && inner !== null && outer !== null) bands.push({ at: rel(p.x, p.y, p.z), inner, outer, color: HZ, opacity: 0.12 });
			// Belts and rings sit at their parent's centre.
			const bi = v("innerRadius"), bo = v("outerRadius");
			const r = related.get(b.uuid);
			if (b.given.class === "belt" && bi !== null && bo !== null && r !== undefined) {
				const selected = b.uuid === ctx.selected;
				const opacity = selected ? 0.6 : (b.given.subtype === "ring" ? 0.45 : 0.2) * fade(r);
				bands.push({ at: rel(p.x, p.y, p.z), inner: bi, outer: bo, color: selected ? ORBIT_SELECTED : BELT, opacity, belt: b.uuid });
			}
		}
		for (const band of bands) {
			const m = new THREE.Mesh(bandGeometry(band.at, band.inner, band.outer, map), new THREE.MeshBasicMaterial({ color: band.color, transparent: true, opacity: band.opacity, side: THREE.DoubleSide, depthWrite: false }));
			// Picked by a ray when no body is near the click.
			if (band.belt) m.userData["belt"] = band.belt;
			this.scene.add(m);
			this.bands.push(m);
		}
	}

	/** Points the camera at the focus from where it looks now, far enough to see its neighbourhood. */
	private fitCamera(focus: BodyInfo, byId: Map<Uuid, BodyInfo>, at: Map<Uuid, AstronomyPosition>, rel: (x: number, y: number, z: number) => V3, map: (p: V3) => THREE.Vector3): void {
		let reach = 0;
		const around = (id: Uuid) => {
			const p = at.get(id);
			if (!p) return;
			for (const q of p.orbit ?? [[p.x, p.y, p.z]]) reach = Math.max(reach, map(rel(...q)).length());
		};
		for (const c of focus.children) if (byId.get(c)?.given.orbit) around(c);
		// With no satellites, its own orbit around its parent.
		if (reach === 0 && focus.given.parent) around(focus.uuid);
		if (!(reach > 0)) reach = 100;
		const dir = this.camera.position.clone().sub(this.controls.target);
		if (dir.lengthSq() === 0) dir.set(0, -1, 0.7);
		dir.normalize().multiplyScalar((reach * 1.15) / Math.tan(((this.camera.fov / 2) * Math.PI) / 180));
		this.controls.target.set(0, 0, 0);
		this.camera.position.copy(dir);
		this.camera.near = Math.max(1e-4, reach / 1e4);
		this.camera.far = Math.max(1e3, reach * 1e3);
		this.camera.updateProjectionMatrix();
		this.controls.update();
	}

	private render(): void {
		if (this.pending) return;
		this.pending = requestAnimationFrame(() => {
			this.pending = 0;
			this.draw();
		});
	}

	private draw(): void {
		const ctx = this.ctx;
		const scale = this.scale;
		// Bodies are sized in pixels: a scene length per pixel at their distance from the camera.
		const perPixel = (2 * Math.tan(((this.camera.fov / 2) * Math.PI) / 180)) / this.height;
		const world = new THREE.Vector3();
		for (const s of this.shown.values()) {
			s.group.getWorldPosition(world);
			const wpp = world.distanceTo(this.camera.position) * perPixel;
			const radius = valueOf(s.info.derived, "radius") ?? valueOf(s.info.derived, "eventHorizon");
			const trueSize = scale && radius ? sizeAt(scale, s.distance, radius) : 0;
			const px = ctx?.sizes === "true" ? Math.max(1.5, trueSize / wpp) : Math.max(DOT[s.info.given.class] ?? 3, trueSize / wpp);
			s.oriented.scale.setScalar(px * wpp * (s.info.uuid === ctx?.selected ? 1.25 : 1));
		}
		this.camera.updateMatrixWorld();
		for (const s of this.shown.values()) if (s.orbit?.material instanceof THREE.LineDashedMaterial) this.dashOnScreen(s.orbit);
		this.renderer.render(this.scene, this.camera);
		this.labels.render(this.scene, this.camera);
	}

	/**
	 * A dashed line's distances along it in pixels on screen rather than scene units, so its dashes
	 * keep one size however far each part is from the camera. Redone on every frame drawn, since
	 * rendering is on demand. A segment crossing behind the camera adds nothing.
	 */
	private dashOnScreen(line: THREE.Line): void {
		const pos = line.geometry.getAttribute("position");
		if (!pos) return;
		let dist = line.geometry.getAttribute("lineDistance") as THREE.BufferAttribute | undefined;
		if (!dist || dist.count !== pos.count) {
			dist = new THREE.Float32BufferAttribute(new Float32Array(pos.count), 1);
			line.geometry.setAttribute("lineDistance", dist);
		}
		const v = new THREE.Vector3();
		let total = 0, px = 0, py = 0, ahead = false;
		for (let i = 0; i < pos.count; i++) {
			v.fromBufferAttribute(pos, i).applyMatrix4(line.matrixWorld).project(this.camera);
			const x = ((v.x + 1) / 2) * this.width, y = ((1 - v.y) / 2) * this.height;
			const inFront = v.z <= 1;
			if (i > 0 && ahead && inFront) total += Math.hypot(x - px, y - py);
			dist.setX(i, total);
			px = x;
			py = y;
			ahead = inFront;
		}
		dist.needsUpdate = true;
	}

	/**
	 * Picks the body drawn nearest a point on screen, within a few pixels of its disc; failing one,
	 * the nearest belt or ring under the point.
	 */
	private pickAt(clientX: number, clientY: number): void {
		const ctx = this.ctx;
		if (!ctx) return;
		const rect = this.renderer.domElement.getBoundingClientRect();
		const v = new THREE.Vector3();
		let best: { id: Uuid; d: number } | null = null;
		for (const s of this.shown.values()) {
			s.group.getWorldPosition(v);
			const depth = v.distanceTo(this.camera.position);
			v.project(this.camera);
			if (v.z > 1) continue;
			const x = ((v.x + 1) / 2) * rect.width + rect.left;
			const y = ((1 - v.y) / 2) * rect.height + rect.top;
			const perPixel = (2 * depth * Math.tan(((this.camera.fov / 2) * Math.PI) / 180)) / this.height;
			const r = s.oriented.scale.x / perPixel;
			const d = Math.hypot(x - clientX, y - clientY) - r;
			if (d < PICK_PX && (!best || d < best.d)) best = { id: s.info.uuid, d };
		}
		if (best) {
			ctx.pick(best.id);
			return;
		}
		const ray = new THREE.Raycaster();
		ray.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2), this.camera);
		const hit = ray.intersectObjects(this.bands.filter((m) => m.userData["belt"]), false)[0];
		if (hit) ctx.pick(hit.object.userData["belt"] as Uuid);
	}
}

/** Its equatorial axes and rotation, onto the body's groups. */
function orient(s: Shown, p: AstronomyPosition): void {
	const [x, y, z] = p.axes;
	const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z));
	s.oriented.quaternion.setFromRotationMatrix(m);
	s.spin.rotation.set(0, 0, p.rotation ?? 0);
	s.spin.visible = p.rotation !== null;
}

/** Names for the focus, what it orbits, its satellites and siblings, and every star and planet. */
function labelled(b: BodyInfo, focus: BodyInfo, byId: Map<Uuid, BodyInfo>): boolean {
	if (b.given.class === "star" || b.given.class === "remnant" || b.depth === 1) return true;
	if (b.uuid === focus.uuid || b.given.parent === focus.uuid || b.uuid === focus.given.parent) return true;
	if (b.given.parent !== null && b.given.parent === focus.given.parent) return true;
	return byId.get(b.given.parent ?? "")?.given.parent === focus.uuid;
}

/** Steps around a band and across it: fine enough that its flat triangles follow the mapping. */
const BAND_AROUND = 256;
const BAND_ACROSS = 16;

/**
 * A band in the reference plane around `at`, m from the focus, between two radii, m, with every
 * vertex mapped to the scene. Radii step geometrically, as the log scale spaces them.
 */
function bandGeometry(at: V3, inner: number, outer: number, map: (p: V3) => THREE.Vector3): THREE.BufferGeometry {
	const radii: number[] = [];
	for (let j = 0; j <= BAND_ACROSS; j++) {
		const t = j / BAND_ACROSS;
		radii.push(inner > 0 ? inner * (outer / inner) ** t : inner + (outer - inner) * t);
	}
	const vertices: number[] = [];
	const index: number[] = [];
	const row = BAND_ACROSS + 1;
	for (let i = 0; i <= BAND_AROUND; i++) {
		const a = (2 * Math.PI * i) / BAND_AROUND;
		const c = Math.cos(a), s = Math.sin(a);
		for (const r of radii) {
			const q = map([at[0] + r * c, at[1] + r * s, at[2]]);
			vertices.push(q.x, q.y, q.z);
		}
		if (i < BAND_AROUND) {
			for (let j = 0; j < BAND_ACROSS; j++) {
				const k = i * row + j;
				index.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
			}
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
	g.setIndex(index);
	return g;
}

/** The equator: a ring in the xy plane. */
function circle(r: number, n: number): THREE.BufferGeometry {
	const pts: THREE.Vector3[] = [];
	for (let i = 0; i < n; i++) {
		const a = (2 * Math.PI * i) / n;
		pts.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), 0));
	}
	return new THREE.BufferGeometry().setFromPoints(pts);
}

/** The prime meridian: pole to pole through longitude 0, just above the surface. */
function halfCircle(r: number, n: number): THREE.BufferGeometry {
	const pts: THREE.Vector3[] = [];
	for (let i = 0; i <= n; i++) {
		const lat = -Math.PI / 2 + (Math.PI * i) / n;
		pts.push(new THREE.Vector3(r * Math.cos(lat), 0, r * Math.sin(lat)));
	}
	return new THREE.BufferGeometry().setFromPoints(pts);
}
