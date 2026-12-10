// Body commands and astronomy queries: docs/design/astronomy.md.
import { describe, expect, it } from "vitest";
import type { BodyDraft, CommandResult, EntityData, Uuid } from "@lorebat/protocol";
import { text, uuid } from "./helpers.js";
import { Harness } from "./harness.js";

/** The fixture's own central body, the Sun, which the tests below leave alone. */
const FIXTURE_SYSTEM = uuid(14);
const DAY = 86_400;
const q = <U extends string>(m: number, e: number, unit: U) => ({ m, e, unit });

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

const moonDraft = (earth: Uuid, inclination = 0): BodyDraft => ({
	name: "Moon",
	class: "terrestrial",
	parent: earth,
	bulk: { mass: q(7342, 19, "kg"), radius: q(17374, -1, "km") },
	orbit: { period: q(27321661, -6, "earthDay"), eccentricity: { m: 0, e: 0 }, inclination: { m: inclination, e: 0 } },
	spin: { mode: "locked" },
});

/** Sol, a Sun-like star at the centre, with Earth and the Moon. */
function solar(h: Harness) {
	const sunDraft: BodyDraft = { name: "Sol", class: "star", parent: null, age: q(46, -1, "gigayear"), bulk: { mass: q(1, 0, "solarMass"), luminosity: q(1, 0, "solarLuminosity"), pinned: ["mass", "luminosity"] } };
	const sun = created(h.cmd("body.create", { draft: sunDraft }));
	const earthDraft: BodyDraft = {
		name: "Earth",
		class: "terrestrial",
		parent: sun,
		bulk: { mass: q(1, 0, "earthMass"), radius: q(6371, 0, "km"), pinned: ["mass", "radius"] },
		orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 167, e: -4 }, pinned: ["semiMajorAxis", "eccentricity"] },
		spin: { period: q(86164, 0, "s") },
	};
	const earth = created(h.cmd("body.create", { draft: earthDraft }));
	const moon = created(h.cmd("body.create", { draft: moonDraft(earth) }));
	return { sun, earth, moon, sunDraft, earthDraft };
}

describe("body commands", () => {
	it("creates a system tree and derives it", () => {
		const h = opened();
		const { sun, earth, moon } = solar(h);
		const info = h.q("astronomy.info", {});
		expect(info.systems).toEqual([sun, FIXTURE_SYSTEM]);
		expect(info.bodies.filter((b) => b.system === sun).map((b) => b.uuid)).toEqual([sun, earth, moon]);
		const e = info.bodies.find((b) => b.uuid === earth)!;
		expect(e.children).toEqual([moon]);
		expect(e.depth).toBe(1);
		expect(e.derived.values.period!.value / DAY).toBeCloseTo(365.256, 2);
		expect(e.derived.values.period!.state).toBe("derived");
		expect(info.bodies.find((b) => b.uuid === moon)!.derived.values.synodicPeriod!.value / DAY).toBeCloseTo(29.53, 2);
	});

	it("stores only what was given, as typed, pins included", () => {
		const h = opened();
		const { earth } = solar(h);
		const stored = get(h, earth)!;
		expect(stored["orbit"]).toEqual({ semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 167, e: -4 }, pinned: ["semiMajorAxis", "eccentricity"] });
		const batch = h.batch();
		const file = batch.writes.find((f) => f.path === `bodies/${earth}.json`)!;
		expect(text(file)).toContain('"semiMajorAxis": {\n\t\t\t"m": 1,');
		expect(text(file)).not.toContain("hillRadius");
		expect(text(file)).not.toContain("\"state\"");
	});

	it("swaps a pinned input for another in one edit", () => {
		const h = opened();
		const { earth, earthDraft } = solar(h);
		const r = h.cmd("body.edit", { body: earth, draft: { ...earthDraft, orbit: { period: q(1, 0, "julianYear"), eccentricity: { m: 167, e: -4 }, pinned: ["eccentricity", "period"] } } });
		expect(r.status).toBe("committed");
		const e = h.q("astronomy.info", {}).bodies.find((b) => b.uuid === earth)!;
		expect(e.given.orbit!.semiMajorAxis).toBeUndefined();
		expect(e.derived.values.period).toEqual({ value: 365.25 * DAY, state: "pinned" });
		expect(e.derived.values.semiMajorAxis!.state).toBe("derived");
		expect(e.derived.values.semiMajorAxis!.value / 1.495978707e11).toBeCloseTo(1, 3);
	});

	it("converts an ended star into a remnant", () => {
		const h = opened();
		const { sun, earth } = solar(h);
		expect(h.cmd("body.convert", { body: sun, to: "whiteDwarf" }).status).toBe("committed");
		const s = get(h, sun)!;
		expect(s["class"]).toBe("remnant");
		expect(s["subtype"]).toBe("whiteDwarf");
		expect(s["age"]).toEqual(q(46, -1, "gigayear"));
		const info = h.q("astronomy.info", {});
		expect(info.bodies.find((b) => b.uuid === sun)!.derived.values.mass!.value / 1.989e30).toBeCloseTo(0.503, 2);
		expect(info.bodies.find((b) => b.uuid === earth)!.system).toBe(sun);
		expect(h.cmd("body.convert", { body: earth, to: "blackHole" }).status).toBe("rejected");
	});

	it("turns a body into a ring around its parent", () => {
		const h = opened();
		const { earth, moon } = solar(h);
		expect(h.cmd("body.convert", { body: moon, to: "ring" }).status).toBe("committed");
		const m = get(h, moon)!;
		expect(m["class"]).toBe("belt");
		expect(m["orbit"]).toBeUndefined();
		expect(m["parent"]).toBe(earth);
		const info = h.q("astronomy.info", {}).bodies.find((b) => b.uuid === earth)!;
		expect(info.derived.traits).toContain("ringed");
	});

	it("refuses invalid bodies", () => {
		const h = opened();
		const { sun, earth, moon, earthDraft } = solar(h);
		const reason = (r: CommandResult) => (r.status === "rejected" ? r.reason : r.status);
		expect(reason(h.cmd("body.create", { draft: { ...earthDraft, name: "Lost", parent: null } }))).toBe("invalidBody");
		expect(reason(h.cmd("body.create", { draft: { ...earthDraft, name: " " } }))).toBe("invalidBody");
		expect(reason(h.cmd("body.create", { draft: { ...earthDraft, name: "Kind", kind: "planet" } as BodyDraft }))).toBe("invalidBody");
		expect(reason(h.cmd("body.edit", { body: earth, draft: { ...earthDraft, orbit: { semiMajorAxis: q(1, 0, "au"), eccentricity: { m: 1, e: 0 } } } }))).toBe("invalidBody");
		expect(reason(h.cmd("body.edit", { body: earth, draft: { ...earthDraft, parent: moon } }))).toBe("loop");
		expect(reason(h.cmd("body.setParent", { body: earth, parent: moon }))).toBe("loop");
		expect(reason(h.cmd("body.setParent", { body: sun, parent: earth }))).toBe("unsupported");
		expect(reason(h.cmd("body.create", { draft: { ...earthDraft, name: "Local", orbit: { period: q(300, 0, "localDay" as "earthDay") } } }))).toBe("invalidBody");
	});

	it("reparents", () => {
		const h = opened();
		const { sun, moon } = solar(h);
		expect(h.cmd("body.setParent", { body: moon, parent: sun }).status).toBe("committed");
		expect(get(h, moon)!["parent"]).toBe(sun);
	});

	it("asks before deleting a subtree", () => {
		const h = opened();
		const { sun, earth, moon } = solar(h);
		const article = created(h.cmd("article.create", { subject: earth, body: "Home." }));

		const asked = h.cmd("body.delete", { body: earth });
		if (asked.status !== "needsConfirmation") throw new Error(asked.status);
		expect(asked.prompt.kind).toBe("deleteSubtree");
		expect(asked.prompt.subjects).toEqual([earth, moon]);
		expect(h.cmd("body.delete", { body: earth, token: asked.token }).status).toBe("committed");
		expect(get(h, earth)).toBeNull();
		expect(get(h, moon)).toBeNull();
		expect(get(h, sun)).not.toBeNull();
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
	it("gives each calendar the solar day of the world it is kept on", () => {
		const h = opened();
		const { earth } = solar(h);
		const cal = created(h.cmd("calendar.create", { name: "Sol reckoning" }));
		const draft = { ...get(h, cal)! } as Record<string, unknown>;
		for (const k of ["uuid", "type", "version"]) delete draft[k];
		expect(h.cmd("calendar.edit", { calendar: cal, value: { ...draft, body: earth } as never, mode: "keepMoments" }).status).toBe("committed");
		// A sidereal day of 86164 s on a 1 au orbit: a solar day close to 24 hours, but not exactly.
		const day = h.q("timeline.info", {}).calendars.find((c) => c.id === cal)!.day;
		expect(day).toBeCloseTo(86_400, -1);
		expect(day).not.toBe(86_400);
		// The fixture's Gregorian calendar keeps its exact 24 hours.
		expect(h.q("timeline.info", {}).calendars[0]!.day).toBe(86_400);
	});

	it("places bodies and measures distances", () => {
		const h = opened();
		const { sun, earth, moon } = solar(h);
		const p = h.q("astronomy.positions", { system: sun, t: 0 });
		expect(p.bodies.map((b) => b.uuid)).toEqual([sun, earth, moon]);
		expect(p.bodies[0]!.orbit).toBeNull();
		expect(p.bodies[1]!.orbit!.length).toBeGreaterThan(10);
		expect(() => h.q("astronomy.positions", { system: earth, t: 0 })).toThrow(/central body/);
		const d = h.q("astronomy.distance", { a: earth, b: moon, t: 0, span: 30 * DAY });
		expect(d.now! / 1e3).toBeCloseTo(384_000, -4);
		expect(d.min!).toBeLessThanOrEqual(d.now!);
		expect(d.synodicPeriod! / DAY).toBeCloseTo(29.53, 2);
	});

	it("gives 3D orbits and orientation with positions", () => {
		const h = opened();
		const { sun, earth } = solar(h);
		const p = h.q("astronomy.positions", { system: sun, t: 0 });
		const e = p.bodies.find((b) => b.uuid === earth)!;
		expect(e.orbit![0]!.length).toBe(3);
		e.axes[2].forEach((x, i) => expect(x).toBeCloseTo([0, 0, 1][i]!, 12));
		expect(e.rotation).toBe(0);
		expect(p.bodies.find((b) => b.uuid === sun)!.rotation).toBeNull();
	});

	it("shows the sky from a body and searches for eclipses", () => {
		const h = opened();
		const { sun, earth, moon } = solar(h);
		const sky = h.q("astronomy.sky", { observer: earth, t: 10 * DAY });
		expect(sky.place).toBeNull();
		expect(sky.bodies!.map((b) => b.uuid)).toEqual([sun, moon]);
		const m = sky.bodies!.find((b) => b.uuid === moon)!;
		expect(m.illuminated).not.toBeNull();
		expect(m.azimuth).toBeNull();
		const placed = h.q("astronomy.sky", { observer: earth, t: 10 * DAY, lat: 40, lon: -75 });
		const ps = placed.bodies!.find((b) => b.uuid === sun)!;
		expect(ps.altitude).not.toBeNull();
		// The place's view of the Sun differs from the centre's only by parallax.
		expect(ps.ra).toBeCloseTo(sky.bodies![0]!.ra, 2);
		expect(ps.dec).toBeCloseTo(sky.bodies![0]!.dec, 2);

		// Inclined 30°, the Moon passes far from the Sun and from Earth's shadow.
		h.cmd("body.edit", { body: moon, draft: moonDraft(earth, 30) });
		const before = h.q("astronomy.eclipses", { observer: earth, from: 0, to: 365 * DAY }).eclipses;
		expect(before.length).toBeLessThan(8);
		h.cmd("body.edit", { body: moon, draft: moonDraft(earth) });
		const r = h.q("astronomy.eclipses", { observer: earth, from: 0, to: 365 * DAY });
		expect(r.truncated).toBe(false);
		expect(r.eclipses.filter((e) => e.kind === "solar").length).toBeGreaterThanOrEqual(12);
		expect(r.eclipses.filter((e) => e.kind === "lunar").every((e) => e.from === moon && e.near === earth && e.far === sun)).toBe(true);
		expect(() => h.q("astronomy.eclipses", { observer: earth, from: 0, to: 1e7 * DAY })).toThrow(/spans at most/);
		expect(() => h.q("astronomy.sky", { observer: earth, t: 0, lat: 100, lon: 0 })).toThrow(/lat/);
	});

	it("gives a body a wiki page with a panel", () => {
		const h = opened();
		const { earth, moon } = solar(h);
		const page = h.page(earth);
		const rows = page.panel.flatMap((s) => s.rows.map((r) => r.label));
		expect(rows).toEqual(expect.arrayContaining(["Type", "Orbits", "Orbited by", "Year", "Day", "Traits"]));
		expect(h.page(moon).panel.flatMap((s) => s.rows.map((r) => r.label))).toContain("Month");
	});
});
