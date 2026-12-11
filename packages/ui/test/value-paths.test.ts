// Live values as dotted paths: docs/wiki/live-values.md.
import { describe, expect, it } from "vitest";
import type { ValueEntity } from "@lorebat/protocol";
import { renderMarkdown } from "../src/wiki/markdown.js";
import { completePath, matchPath } from "../src/wiki/value-paths.js";

const SUN = "00000000-0000-4000-8000-000000000001";
const EARTH = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const body = (uuid: string, name: string): ValueEntity => ({ uuid, namespace: "astronomy", name, detail: "central body", fields: [{ field: "mass", text: "2e30 kg" }] });
const catalog = [body(SUN, "Sun"), body(EARTH, "New Earth"), body(OTHER, "New Earth")];
const paths = (typed: string) => completePath(typed, catalog).map((o) => o.path);

describe("completing a path", () => {
	it("goes namespace, entity, field", () => {
		expect(paths("ast")).toEqual(["astronomy."]);
		expect(paths("peo")).toEqual([]);
		expect(paths("astronomy.su")).toEqual(["astronomy.Sun."]);
		expect(paths("Astronomy.sun.m")).toEqual(["astronomy.Sun.mass"]);
		expect(paths("The Vale")).toEqual([]);
	});

	it("matches a whole path only when one entity answers to it", () => {
		expect(matchPath("astronomy.sun.mass", catalog)).toEqual({ uuid: SUN, field: "mass" });
		expect(matchPath("astronomy.new earth.mass", catalog)).toBeNull();
		expect(matchPath("astronomy.sun.day", catalog)).toBeNull();
	});
});

describe("rendering a value", () => {
	const ref = `${SUN}#mass`;
	const render = (v: Parameters<typeof renderMarkdown>[2]) => renderMarkdown(`It weighs [[${ref}]].`, {}, v);

	it("shows its text, linked to its page", () => {
		expect(render({ [ref]: { path: "astronomy.Sun.mass", text: "<2e30> kg", page: SUN } })).toContain(`<a class="evalue" title="astronomy.Sun.mass" href="#/p/${SUN}">&lt;2e30&gt; kg</a>`);
	});

	it("shows a value that isn't there as missing", () => {
		expect(render({ [ref]: { path: "astronomy.Sun.mass", text: null, page: SUN } })).toContain('class="elink missing"');
		expect(render({})).toContain('class="elink pending"');
	});
});
