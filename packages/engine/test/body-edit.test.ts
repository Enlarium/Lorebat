// Body commands and astronomy queries: docs/design/astronomy.md.
import { describe, expect, it } from "vitest";
import type { BodyDraft, CommandResult, EntityData, Uuid } from "@lorebat/protocol";
import { text, uuid } from "./helpers.js";
import { Harness } from "./harness.js";

/** The fixture's own system, which the tests below leave alone. */
const FIXTURE_SYSTEM = uuid(13);
const DAY = 86_400;

function opened(): Harness {
	const h = new Harness();
	h.open();
	return h;
}

function created(r: CommandResult): Uuid {
	if (r.status !== "committed") throw new Error(JSON.stringify(r));
	return r.created[0]!;
}

function get(h: Harness, id: Uuid): EntityData | null {
	return h.q("entity.get", { ids: [id] })[0] ?? null;
}

/** Sol, Sun, Earth and Moon. */
function solar(h: Harness) {
	const sol = created(h.cmd("body.create", { draft: { name: "Sol", kind: "system", parent: null } }));
	const sun = created(h.cmd("body.create", { draft: { name: "Sun", kind: "star", parent: sol, mass: { m: 1, e: 0, unit: "solarMass" }, luminosity: { m: 1, e: 0, unit: "solarLuminosity" } } }));
	const earthDraft: BodyDraft = {
		name: "Earth",
		kind: "planet",
		parent: sun,
		mass: { m: 1, e: 0, unit: "earthMass" },
		radius: { m: 6371, e: 0, unit: "km" },
		orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, eccentricity: { m: 167, e: -4 } },
		spin: { period: { m: 86164, e: 0, unit: "s" } },
	};
	const earth = created(h.cmd("body.create", { draft: earthDraft }));
	const moon = created(
		h.cmd("body.create", { draft: { name: "Moon", kind: "moon", parent: earth, mass: { m: 7342, e: 19, unit: "kg" }, orbit: { period: { m: 27321661, e: -6, unit: "earthDay" } } } }),
	);
	return { sol, sun, earth, moon, earthDraft };
}

describe("body commands", () => {
	it("creates a system tree and derives it", () => {
		const h = opened();
		const { sol, sun, earth, moon } = solar(h);
		const info = h.q("astronomy.info", {});
		expect(info.systems).toEqual([sol, FIXTURE_SYSTEM]);
		expect(info.bodies.filter((b) => b.system === sol).map((b) => b.uuid)).toEqual([sol, sun, earth, moon]);
		const e = info.bodies.find((b) => b.uuid === earth)!;
		expect(e.children).toEqual([moon]);
		expect(e.depth).toBe(2);
		expect(e.derived.period! / DAY).toBeCloseTo(365.256, 2);
		expect(info.bodies.find((b) => b.uuid === moon)!.derived.synodicPeriod! / DAY).toBeCloseTo(29.53, 2);
	});

	it("stores only what was given, as typed", () => {
		const h = opened();
		const { earth } = solar(h);
		const stored = get(h, earth)!;
		expect(stored["orbit"]).toEqual({ semiMajorAxis: { m: 1, e: 0, unit: "au" }, eccentricity: { m: 167, e: -4 } });
		const batch = h.batch();
		const file = batch.writes.find((f) => f.path === `bodies/${earth}.json`)!;
		expect(text(file)).toContain('"semiMajorAxis": {\n\t\t\t"m": 1,');
		expect(text(file)).not.toContain("angularMomentum");
	});

	it("swaps the given member of a pair in one edit", () => {
		const h = opened();
		const { earth, earthDraft } = solar(h);
		const L = h.q("astronomy.info", {}).bodies.find((b) => b.uuid === earth)!.derived.orbitalMomentum!;
		const r = h.cmd("body.edit", { body: earth, draft: { ...earthDraft, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, angularMomentum: { m: Math.round(L / 1e28), e: 28, unit: "kgm2s" } } } });
		expect(r.status).toBe("committed");
		const e = h.q("astronomy.info", {}).bodies.find((b) => b.uuid === earth)!;
		expect(e.given.orbit!.eccentricity).toBeUndefined();
		expect(e.derived.eccentricity!).toBeCloseTo(0.0167, 4);
	});

	it("refuses invalid bodies", () => {
		const h = opened();
		const { sol, sun, earth, moon, earthDraft } = solar(h);
		const reason = (r: CommandResult) => (r.status === "rejected" ? r.reason : r.status);
		expect(reason(h.cmd("body.create", { draft: { name: "Lost", kind: "planet", parent: null } }))).toBe("invalidBody");
		expect(reason(h.cmd("body.create", { draft: { name: " ", kind: "planet", parent: sun } }))).toBe("invalidBody");
		expect(reason(h.cmd("body.edit", { body: earth, draft: { ...earthDraft, orbit: { semiMajorAxis: { m: 1, e: 0, unit: "au" }, eccentricity: { m: 1, e: 0 } } } }))).toBe("invalidBody");
		expect(reason(h.cmd("body.edit", { body: earth, draft: { ...earthDraft, parent: moon } }))).toBe("loop");
		expect(reason(h.cmd("body.setParent", { body: sun, parent: moon }))).toBe("loop");
		expect(reason(h.cmd("body.setParent", { body: sol, parent: sun }))).toBe("unsupported");
		expect(reason(h.cmd("body.edit", { body: earth, draft: { ...earthDraft, kind: "system", parent: null } }))).toBe("unsupported");
		expect(reason(h.cmd("timeline.setHome", { body: sol }))).toBe("unsupported");
	});

	it("reparents", () => {
		const h = opened();
		const { sun, moon } = solar(h);
		expect(h.cmd("body.setParent", { body: moon, parent: sun }).status).toBe("committed");
		expect(get(h, moon)!["parent"]).toBe(sun);
	});

	it("asks before deleting a subtree, and clears the home world in it", () => {
		const h = opened();
		const { sun, earth, moon } = solar(h);
		expect(h.cmd("timeline.setHome", { body: earth }).status).toBe("committed");
		const info = h.q("timeline.info", {});
		expect(info.home).toBe(earth);
		const article = created(h.cmd("article.create", { subject: earth, body: "Home." }));

		const asked = h.cmd("body.delete", { body: earth });
		if (asked.status !== "needsConfirmation") throw new Error(asked.status);
		expect(asked.prompt.kind).toBe("deleteSubtree");
		expect(asked.prompt.subjects).toEqual([earth, moon]);
		expect(h.cmd("body.delete", { body: earth, token: asked.token }).status).toBe("committed");
		expect(get(h, earth)).toBeNull();
		expect(get(h, moon)).toBeNull();
		expect(get(h, sun)).not.toBeNull();
		const after = h.q("timeline.info", {});
		expect(after.home).toBeNull();
		expect(after.dayLengthMs).toBe(86_400_000);
		const a = get(h, article)!;
		expect(a["subject"]).toBeUndefined();
		expect(a["title"]).toBe("Earth");
	});

	it("undoes as one step", () => {
		const h = opened();
		const { earth, earthDraft } = solar(h);
		h.cmd("body.edit", { body: earth, draft: { ...earthDraft, name: "Terra" } });
		expect(get(h, earth)!["name"]).toBe("Terra");
		h.cmd("history.undo", {});
		expect(get(h, earth)!["name"]).toBe("Earth");
	});
});

describe("astronomy queries", () => {
	it("takes the day from the home world's solar day", () => {
		const h = opened();
		const { earth } = solar(h);
		// A sidereal day of 86164 s on a 1 au orbit: a solar day close to 24 hours, but not exactly.
		expect(h.cmd("timeline.setHome", { body: earth }).status).toBe("committed");
		const a = h.q("astronomy.info", {});
		expect(a.home).toBe(earth);
		expect(a.dayLengthMs / 1000).toBeCloseTo(86_400, -1);
		expect(a.dayLengthMs).not.toBe(86_400_000);
		expect(h.q("timeline.info", {}).dayLengthMs).toBe(a.dayLengthMs);
	});

	it("warns when the home world's day depends on the timeline's day", () => {
		const h = opened();
		const { sun } = solar(h);
		const world = created(
			h.cmd("body.create", { draft: { name: "Loop", kind: "planet", parent: sun, orbit: { period: { m: 300, e: 0, unit: "localDay" } }, spin: { period: { m: 1, e: 0, unit: "localDay" } } } }),
		);
		expect(h.cmd("timeline.setHome", { body: world }).status).toBe("committed");
		const a = h.q("astronomy.info", {});
		expect(a.dayLengthMs).toBe(86_400_000);
		expect(a.bodies.find((b) => b.uuid === world)!.warnings.map((w) => w.code)).toContain("homeDay");
	});

	it("places bodies and measures distances", () => {
		const h = opened();
		const { sol, sun, earth, moon } = solar(h);
		const p = h.q("astronomy.positions", { system: sol, day: 0 });
		expect(p.bodies.map((b) => b.uuid)).toEqual([sol, sun, earth, moon]);
		expect(p.bodies[1]!.orbit).toBeNull();
		expect(p.bodies[2]!.orbit!.length).toBeGreaterThan(10);
		const d = h.q("astronomy.distance", { a: earth, b: moon, day: 0, span: 30 });
		expect(d.now! / 1e3).toBeCloseTo(384_000, -4);
		expect(d.min!).toBeLessThanOrEqual(d.now!);
		expect(d.synodicPeriod! / DAY).toBeCloseTo(29.53, 2);
	});

	it("gives 3D orbits and orientation with positions", () => {
		const h = opened();
		const { sol, earth } = solar(h);
		const p = h.q("astronomy.positions", { system: sol, day: 0 });
		const e = p.bodies.find((b) => b.uuid === earth)!;
		expect(e.orbit![0]!.length).toBe(3);
		e.axes[2].forEach((x, i) => expect(x).toBeCloseTo([0, 0, 1][i]!, 12));
		expect(e.rotation).toBe(0);
		expect(p.bodies.find((b) => b.uuid === sol)!.rotation).toBeNull();
	});

	it("shows the sky from a body and searches for eclipses", () => {
		const h = opened();
		const { sol, sun, earth, moon } = solar(h);
		const sky = h.q("astronomy.sky", { observer: earth, day: 10 });
		expect(sky.place).toBeNull();
		expect(sky.bodies!.map((b) => b.uuid)).toEqual([sun, moon]);
		const m = sky.bodies!.find((b) => b.uuid === moon)!;
		expect(m.illuminated).not.toBeNull();
		expect(m.azimuth).toBeNull();
		const placed = h.q("astronomy.sky", { observer: earth, day: 10, lat: 40, lon: -75 });
		const ps = placed.bodies!.find((b) => b.uuid === sun)!;
		expect(ps.altitude).not.toBeNull();
		// The place's view of the Sun differs from the centre's only by parallax.
		expect(ps.ra).toBeCloseTo(sky.bodies![0]!.ra, 2);
		expect(ps.dec).toBeCloseTo(sky.bodies![0]!.dec, 2);

		// The Moon has no radius, so it covers nothing; Earth's shadow still falls on it.
		const before = h.q("astronomy.eclipses", { observer: earth, from: 0, to: 365 }).eclipses;
		expect(before.filter((e) => e.kind === "solar")).toEqual([]);
		expect(before.filter((e) => e.kind === "lunar").length).toBeGreaterThanOrEqual(12);
		h.cmd("body.edit", { body: sun, draft: { name: "Sun", kind: "star", parent: sol, mass: { m: 1, e: 0, unit: "solarMass" }, luminosity: { m: 1, e: 0, unit: "solarLuminosity" }, radius: { m: 1, e: 0, unit: "solarRadius" } } });
		h.cmd("body.edit", { body: moon, draft: { name: "Moon", kind: "moon", parent: earth, mass: { m: 7342, e: 19, unit: "kg" }, radius: { m: 17374, e: -1, unit: "km" }, orbit: { period: { m: 27321661, e: -6, unit: "earthDay" } } } });
		const r = h.q("astronomy.eclipses", { observer: earth, from: 0, to: 365 });
		expect(r.truncated).toBe(false);
		expect(r.eclipses.filter((e) => e.kind === "solar").length).toBeGreaterThanOrEqual(12);
		expect(r.eclipses.filter((e) => e.kind === "lunar").every((e) => e.from === moon && e.near === earth && e.far === sun)).toBe(true);
		expect(() => h.q("astronomy.eclipses", { observer: earth, from: 0, to: 1e7 })).toThrow(/spans at most/);
		expect(() => h.q("astronomy.sky", { observer: earth, day: 0, lat: 100, lon: 0 })).toThrow(/lat/);
	});

	it("gives a body a wiki page with a panel", () => {
		const h = opened();
		const { earth, moon } = solar(h);
		const page = h.page(earth);
		const rows = page.panel.flatMap((s) => s.rows.map((r) => r.label));
		expect(rows).toEqual(expect.arrayContaining(["Kind", "Orbits", "Orbited by", "Year", "Day"]));
		expect(h.page(moon).panel.flatMap((s) => s.rows.map((r) => r.label))).toContain("Month");
	});
});
