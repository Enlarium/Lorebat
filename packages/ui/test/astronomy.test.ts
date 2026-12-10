import { describe, expect, it } from "vitest";
import { convertFraction, convertText, fractionText, parseDecimalField, parseFraction, parseQuantity, quantityText, showShort, showValue, siToText } from "../src/astronomy/quantity.js";
import { fitScale, project, radial } from "../src/astronomy/scale.js";
import { fitSpace, sizeAt, toScene } from "../src/astronomy/space-scale.js";
import { showDeg, showRa } from "../src/astronomy/sky-panel.js";
import type { BodyDraft, BodyInfo } from "@lorebat/protocol";
import { changeClass, draftOf, draftOfGiven, FIELDS, parseDraft, pinField, releasedBy, stable, stateOf, unpinField } from "../src/astronomy/draft.js";
import { texToMathML } from "../src/astronomy/math.js";
import { FIELD_CATALOG, helpFor, template, TEMPLATES, VALUE_CATALOG } from "@lorebat/engine/orbits";

const AU = 149_597_870_700;

describe("quantity input", () => {
	it("parses typed values exactly, with their unit", () => {
		expect(parseQuantity({ text: "1.989e30", unit: "kg" }, "Mass")).toEqual({ ok: true, value: { m: 1989, e: 27, unit: "kg" } });
		expect(parseQuantity({ text: "", unit: "kg" }, "Mass")).toEqual({ ok: true, value: undefined });
		expect(parseQuantity({ text: "0", unit: "kg" }, "Mass").ok).toBe(false);
		expect(parseQuantity({ text: "-3", unit: "kg" }, "Mass").ok).toBe(false);
		expect(parseQuantity({ text: "lots", unit: "kg" }, "Mass").ok).toBe(false);
	});

	it("reads back as typed", () => {
		const q = parseQuantity({ text: "1.50", unit: "au" }, "a");
		if (!q.ok || !q.value) throw new Error("parse");
		expect(quantityText(q.value, "km")).toEqual({ text: "1.50", unit: "au" });
	});

	it("checks bounded decimals", () => {
		expect(parseDecimalField("0.0167", "e", 0, 1, true)).toEqual({ ok: true, value: { m: 167, e: -4 } });
		expect(parseDecimalField("1", "e", 0, 1, true).ok).toBe(false);
		expect(parseDecimalField("-0.1", "e", 0, 1, true).ok).toBe(false);
	});

	it("fills a pair's other member from SI", () => {
		expect(siToText(AU, "au")).toBe("1");
		expect(siToText(365.256 * 86_400, "earthDay")).toBe("365.256");
		expect(siToText(null, "au")).toBe("");
	});

	it("shows values in a unit fit for their size, with a familiar one beside it", () => {
		expect(showValue(1.98841e30, "mass")).toBe("1.98841 × 10³⁰ kg (1 M☉)");
		expect(showValue(7.12826e24, "mass")).toBe("7.12826 × 10²⁴ kg (1.19358 M⊕)");
		expect(showValue(1.67164e11, "length")).toBe("1.67164 × 10⁸ km (1.11742 au)");
		expect(showValue(384_400_000, "length")).toBe("384400 km");
		expect(showValue(727_883_000, "radius")).toBe("727883 km (1.04626 R☉)");
		expect(showValue(86_400 * 29.5, "time")).toBe("29.5 Earth days");
		expect(showValue(86_200.47, "time")).toBe("23.9446 h (23 h 56 min 40.5 s)");
		expect(showValue(7.8819e9 * 31_557_600, "time")).toBe("7.8819 billion years");
		expect(showValue(286.15, "climate")).toBe("13 °C (286.15 K)");
		expect(showValue(121_904, "pressure")).toBe("121.904 kPa (1.2031 atm)");
		expect(showValue(5.25772e26, "luminosity")).toBe("5.25772 × 10²⁶ W (1.37349 L☉)");
		expect(showValue(null, "time")).toBe("—");
	});
});

describe("unit conversion in inputs", () => {
	it("converts what is typed when the unit changes", () => {
		expect(convertText({ text: "1", unit: "au" }, "km")).toBe("149597870.7");
		expect(convertText({ text: "13", unit: "celsius" }, "K")).toBe("286.15");
		expect(convertText({ text: "1", unit: "earthMass" }, "solarMass")).toBe("3.00349e-6");
		expect(convertText({ text: "36", unit: "h" }, "earthDay")).toBe("1.5");
		expect(convertText({ text: "1.08257", unit: "solarMass" }, "kg")).toBe("2.1525930137e30");
	});

	it("keeps empty or unreadable text", () => {
		expect(convertText({ text: "", unit: "au" }, "km")).toBe("");
		expect(convertText({ text: "lots", unit: "au" }, "km")).toBe("lots");
	});

	it("moves a share between fraction and percent exactly", () => {
		expect(convertFraction({ text: "0.340136", unit: "fraction" }, "percent")).toBe("34.0136");
		expect(convertFraction({ text: "34.0136", unit: "percent" }, "fraction")).toBe("0.340136");
		expect(parseFraction({ text: "38.6261", unit: "percent" }, "CMF")).toEqual({ ok: true, value: { m: 386261, e: -6 } });
		expect(parseFraction({ text: "120", unit: "percent" }, "CMF").ok).toBe(false);
		expect(fractionText({ m: 306, e: -3 })).toEqual({ text: "30.6", unit: "percent" });
	});

	it("accepts temperatures in °C down to absolute zero", () => {
		expect(parseQuantity({ text: "-40", unit: "celsius" }, "T")).toEqual({ ok: true, value: { m: -40, e: 0, unit: "celsius" } });
		expect(parseQuantity({ text: "-300", unit: "celsius" }, "T").ok).toBe(false);
		expect(parseQuantity({ text: "-3", unit: "K" }, "T").ok).toBe(false);
	});
});

describe("orrery scale", () => {
	it("is linear to scale", () => {
		const s = fitScale("linear", 1, 100, 200);
		expect(radial(s, s.extent)).toBeCloseTo(200);
		expect(radial(s, s.extent / 2)).toBeCloseTo(100);
	});

	it("keeps inner orbits apart on a log scale", () => {
		const s = fitScale("log", 0.39 * AU, 30 * AU, 200);
		expect(radial(s, s.extent)).toBeCloseTo(200);
		expect(radial(s, 0.39 * AU)).toBeGreaterThan(30);
		expect(radial(s, 1 * AU)).toBeLessThan(radial(s, 1.5 * AU));
	});

	it("projects with y up", () => {
		const s = fitScale("linear", 1, 100, 100);
		const [x, y] = project(s, 0, 50);
		expect(x).toBeCloseTo(0);
		expect(y).toBeLessThan(0);
	});
});

describe("3D scale", () => {
	it("keeps directions and orders distances", () => {
		for (const kind of ["log", "linear"] as const) {
			const s = fitSpace(kind, 1e8, 1e12);
			const p = toScene(s, [3e10, -4e10, 1e9]);
			const r = Math.hypot(...p);
			expect(p[0] / r).toBeCloseTo(3e10 / Math.hypot(3e10, 4e10, 1e9), 12);
			let last = 0;
			for (const d of [1e6, 1e8, 1e10, 1e12]) {
				const x = toScene(s, [d, 0, 0])[0];
				expect(x).toBeGreaterThan(last);
				last = x;
			}
			expect(toScene(s, [1e12, 0, 0])[0]).toBeCloseTo(100, 9);
			expect(toScene(s, [0, 0, 0])).toEqual([0, 0, 0]);
		}
	});

	it("sizes a body by the local stretch", () => {
		const log = fitSpace("log", 1e8, 1e12);
		// A small length near r maps to about its size times the slope of the mapping there.
		const at = 5e9, len = 1e6;
		const slope = (toScene(log, [at + len, 0, 0])[0] - toScene(log, [at, 0, 0])[0]) / len;
		expect(sizeAt(log, at, len) / (slope * len)).toBeCloseTo(1, 3);
		expect(sizeAt(fitSpace("linear", 1, 1e12), 0, 1e10)).toBeCloseTo(1, 12);
	});

	it("sizes a ring around the focus as its points are mapped", () => {
		// The habitable zone's radii: exact for a ring around the focus, on either scale.
		for (const kind of ["log", "linear"] as const) {
			const s = fitSpace(kind, 1e8, 1e12);
			for (const a of [0, 1, 2.5]) {
				const p = toScene(s, [3e10 * Math.cos(a), 3e10 * Math.sin(a), 0]);
				expect(Math.hypot(...p)).toBeCloseTo(radial(s, 3e10), 9);
			}
		}
		// On a linear scale a ring around any point keeps its radius.
		const lin = fitSpace("linear", 1, 1e12);
		const c = toScene(lin, [5e11, 0, 0]);
		const q = toScene(lin, [5e11 + 1e10, 0, 0]);
		expect(q[0] - c[0]).toBeCloseTo(radial(lin, 1e10), 9);
	});
});

describe("sky formatting", () => {
	it("shows right ascension in hours and signed degrees", () => {
		expect(showRa(0)).toBe("0h 00m");
		expect(showRa(90)).toBe("6h 00m");
		expect(showRa(359.999)).toBe("0h 00m");
		expect(showDeg(23.44)).toBe("+23.4°");
		expect(showDeg(-5.06)).toBe("−5.1°");
		expect(showDeg(270, false)).toBe("270.0°");
	});
});

describe("draft comparison", () => {
	it("ignores key order", () => {
		expect(stable({ a: 1, b: { d: 2, c: 3 } })).toBe(stable({ b: { c: 3, d: 2 }, a: 1 }));
	});
});

describe("body draft", () => {
	const info = (given: BodyDraft) => ({ uuid: "b", given }) as unknown as BodyInfo;
	const star: BodyDraft = { name: "Star", class: "star", parent: null, age: { m: 46, e: -1, unit: "gigayear" }, bulk: { mass: { m: 108257, e: -5, unit: "solarMass" }, pinned: ["mass"] }, metallicity: { m: 1, e: -1 } };
	const planet: BodyDraft = {
		name: "World",
		class: "terrestrial",
		parent: "a",
		bulk: { mass: { m: 119358, e: -5, unit: "earthMass" }, coreMassFraction: { m: 386261, e: -6 }, pinned: ["coreMassFraction", "mass"] },
		orbit: { semiMajorAxis: { m: 11, e: -1, unit: "au" }, eccentricity: { m: 2, e: -2 }, pinned: ["semiMajorAxis"], epoch: 864_000 },
		albedo: { m: 340136, e: -6 },
		climate: { surfaceTemperature: { m: 13, e: 0, unit: "celsius" }, pinned: ["surfaceTemperature"] },
		atmosphere: { pressure: { m: 121904, e: -3, unit: "kPa" }, gases: [{ gas: "N2", fraction: { m: 772798, e: -6 } }, { gas: "Xenogas", fraction: { m: 227202, e: -6 }, molarMass: { m: 30, e: 0 } }] },
		spin: { solarDay: { m: 24, e: 0, unit: "h" }, pinned: ["solarDay"], axialTilt: { m: 2344, e: -2 }, tiltDirection: { m: 90, e: 0 }, primeMeridian: { m: 1205, e: -1 } },
		appearance: "Green and blue.",
		traits: { habitable: true },
	};

	it("reads a body back unchanged", () => {
		for (const b of [star, planet]) {
			const r = parseDraft(draftOf(info(b)), undefined);
			if (!r.ok) throw new Error(r.message);
			expect(stable(r.value)).toBe(stable(b));
		}
	});

	it("reads every template back unchanged", () => {
		for (const name of Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]) {
			const fields = template(name);
			const b = { name, parent: fields.orbit ? "p" : null, ...fields } as BodyDraft;
			const r = parseDraft(draftOfGiven(b), undefined);
			if (!r.ok) throw new Error(`${name}: ${r.message}`);
			expect(JSON.parse(stable(r.value)), name).toEqual(JSON.parse(stable(b)));
		}
	});

	it("pins what is typed, releasing defaults first, then the oldest pin", () => {
		const d = draftOf(info(planet));
		expect(stateOf(d, "orbit.semiMajorAxis")).toBe("pinned");
		expect(stateOf(d, "orbit.eccentricity")).toBe("default");
		// a with T is no valid pair, so a gives way though the default e comes first.
		expect(releasedBy(d, "orbit.period")).toEqual(["orbit.semiMajorAxis"]);
		(d.text["orbit.period"] as { text: string }).text = "400";
		expect(pinField(d, "orbit.period")).toEqual(["orbit.semiMajorAxis"]);
		expect((d.text["orbit.semiMajorAxis"] as { text: string }).text).toBe("");
		// e, a default, takes the pin; then the periapsis releases the oldest pin, T.
		expect(pinField(d, "orbit.eccentricity")).toEqual([]);
		(d.text["orbit.periapsis"] as { text: string }).text = "0.9";
		expect(pinField(d, "orbit.periapsis")).toEqual(["orbit.period"]);
		const r = parseDraft(d, undefined);
		if (!r.ok) throw new Error(r.message);
		expect(r.value.orbit).toEqual({ eccentricity: { m: 2, e: -2 }, periapsis: { m: 9, e: -1, unit: "au" }, pinned: ["eccentricity", "periapsis"], epoch: 864_000 });
	});

	it("unpins into a solved value when the group holds without it, else keeps a default", () => {
		const bright = draftOf(info({ ...star, bulk: { mass: { m: 1, e: 0, unit: "solarMass" }, luminosity: { m: 2, e: 0, unit: "solarLuminosity" }, pinned: ["mass", "luminosity"] } }));
		unpinField(bright, "bulk.luminosity");
		expect(stateOf(bright, "bulk.luminosity")).toBeNull();
		const r = parseDraft(bright, undefined);
		expect(r.ok && r.value.bulk).toEqual({ mass: { m: 1, e: 0, unit: "solarMass" }, pinned: ["mass"] });
		const d = draftOf(info(planet));
		unpinField(d, "climate.surfaceTemperature");
		expect(stateOf(d, "climate.surfaceTemperature")).toBe("default");
	});

	it("starts a new class from its template, keeping the orbit and the notes", () => {
		const d = changeClass(draftOf(info(planet)), "giant", "iceGiant");
		const r = parseDraft(d, undefined);
		if (!r.ok) throw new Error(r.message);
		expect(r.value.class).toBe("giant");
		expect(r.value.subtype).toBe("iceGiant");
		expect(r.value.orbit?.semiMajorAxis).toEqual(planet.orbit!.semiMajorAxis);
		expect(r.value.appearance).toBe("Green and blue.");
		expect(r.value.climate).toBeUndefined();
		expect(r.value.traits).toBeUndefined();
	});

	it("needs a name and molar mass for another gas", () => {
		const d = draftOf(info(planet));
		d.gases[1]!.molarMass = "";
		expect(parseDraft(d, undefined)).toEqual({ ok: false, message: "Xenogas needs its molar mass, g/mol." });
	});
});

describe("field help", () => {
	it("renders every formula in the catalog", () => {
		for (const [id, e] of [...Object.entries(VALUE_CATALOG), ...Object.entries(FIELD_CATALOG)]) {
			if (!e.formula) continue;
			const out = texToMathML(e.formula);
			expect(out, id).toContain("<math");
			expect(out, id).not.toMatch(/temml-error|ParseError/);
		}
	});

	it("has help for every field the editor draws", () => {
		for (const path of Object.keys(FIELDS)) expect(helpFor(path), path).not.toBeNull();
	});
});

describe("short values", () => {
	it("keeps tables and labels to one unit", () => {
		expect(showShort(7.12826e24, "mass")).toBe("1.1936 M⊕");
		expect(showShort(1.71794e11, "length")).toBe("1.1484 au");
		expect(showShort(86_400, "time")).toBe("24 h");
		expect(showValue(86_400, "time")).toBe("24 h");
	});
});
