import { describe, expect, it } from "vitest";
import { extractLinks, matchLinkAt, replaceLinks } from "../src/links/index.js";
import { uuid } from "./helpers.js";

const A = uuid(1);
const B = uuid(2);
const uuids = (body: string) => extractLinks(body).map((l) => l.uuid);

describe("entity links", () => {
	it("parses both forms", () => {
		expect(matchLinkAt(`[[${A}]]`, 0)).toEqual({ uuid: A, label: null, start: 0, end: 40 });
		expect(matchLinkAt(`[[${A}|the Vale]]`, 0)?.label).toBe("the Vale");
		expect(matchLinkAt(`[[${A}|a|b]]`, 0)?.label).toBe("a|b");
	});

	it("rejects malformed links", () => {
		expect(matchLinkAt(`[[ABCDEF00-0000-4000-8000-000000000001]]`, 0)).toBeNull();
		expect(matchLinkAt(`[[${A}|]]`, 0)).toBeNull();
		expect(matchLinkAt(`[[${A}|a\nb]]`, 0)).toBeNull();
		expect(matchLinkAt(`[[${A}]`, 0)).toBeNull();
		expect(matchLinkAt(`[[not a uuid]]`, 0)).toBeNull();
	});

	it("skips code spans, code blocks, autolinks and escapes", () => {
		const body = [
			`See [[${A}]] and \`[[${B}]]\`.`,
			"",
			"```",
			`[[${B}]]`,
			"```",
			"",
			`    [[${B}]]`,
			"",
			`<https://x.invalid/[[${B}]]> \\[[${B}]] ok [[${B}|b]]`,
		].join("\n");
		expect(uuids(body)).toEqual([A, B]);
		expect(extractLinks(body)[1]!.label).toBe("b");
	});

	it("treats an unclosed fence as running to the end", () => {
		expect(uuids(`[[${A}]]\n~~~\n[[${B}]]\n`)).toEqual([A]);
	});

	it("does not treat an indented line inside a paragraph as code", () => {
		expect(uuids(`text\n    [[${A}]]`)).toEqual([A]);
	});

	it("replaces links", () => {
		expect(replaceLinks(`x [[${A}]] y [[${B}|z]]`, (l) => l.label ?? "A")).toBe("x A y z");
	});
});
