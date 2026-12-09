import { describe, expect, it } from "vitest";
import { classifyPath, pathFor } from "../src/io/layout.js";

describe("classifyPath", () => {
	it.each([
		["project.json", { kind: "root", type: "project" }],
		["view.json", { kind: "root", type: "view" }],
		["events/abc.json", { kind: "entity", folder: "events", type: "event", stem: "abc" }],
		["people/abc.json", { kind: "entity", folder: "people", type: "person", stem: "abc" }],
		["articles/abc.md", { kind: "body", stem: "abc" }],
		["README.md", { kind: "ignored" }],
		["notes/anything.txt", { kind: "ignored" }],
		[".git/config", { kind: "ignored" }],
		["events/.DS_Store", { kind: "ignored" }],
		[".hidden/events/x.json", { kind: "ignored" }],
		["events/abc.md", { kind: "stray" }],
		["events/abc.txt", { kind: "stray" }],
		["events/sub/abc.json", { kind: "stray" }],
		["events/.json", { kind: "ignored" }],
		["events/x.json.bak", { kind: "stray" }],
	])("%s", (path, expected) => {
		expect(classifyPath(path)).toEqual(expected);
	});
});

describe("pathFor", () => {
	it("places root and typed entities", () => {
		expect(pathFor("settings", "u")).toBe("settings.json");
		expect(pathFor("person", "u")).toBe("people/u.json");
		expect(pathFor("language", "u")).toBe("languages/u.json");
		expect(pathFor("body", "u")).toBe("bodies/u.json");
	});
});
