import { describe, expect, it } from "vitest";
import type { FatalProblem } from "@lorebat/protocol";
import { loadProject, type LoadResult } from "../src/io/load.js";
import { editJson, readFixture, uuid, withFile } from "./helpers.js";

const base = readFixture("minimal");

function problems(result: LoadResult): Pick<FatalProblem, "code" | "path">[] {
	if (result.ok || result.kind !== "invalidProject") throw new Error(`expected invalidProject, got ${JSON.stringify(result)}`);
	return result.problems.map(({ code, path }) => ({ code, path }));
}

describe("loadProject", () => {
	it("loads the minimal fixture", () => {
		const result = loadProject(base);
		if (!result.ok) throw new Error(JSON.stringify(result));
		expect(result.entities.size).toBe(25);
		expect(result.entities.get(uuid(30))?.path).toBe(`people/${uuid(30)}.json`);
		expect(result.bodies.get(uuid(21))).toBe(`# Ada\n\nAda of [[${uuid(81)}]], in [[${uuid(80)}|the Vale]].\n`);
		expect(result.misplaced).toEqual([]);
	});

	it("ignores dot entries and unknown root entries", () => {
		const files = withFile(withFile(base, ".git/HEAD", "ref: x"), "notes/todo.txt", "\xff");
		expect(loadProject(files).ok).toBe(true);
	});

	describe("not a Lorebat project", () => {
		it.each([
			["no project.json", withFile(base, "project.json", undefined)],
			["no format marker", editJson(base, "project.json", (v) => delete v["format"])],
			["another format", editJson(base, "project.json", (v) => (v["format"] = "dotnet"))],
			["a .NET project.json", withFile(base, "project.json", '{"version": "1.0.0-*", "dependencies": {}}')],
			["unreadable project.json", withFile(base, "project.json", "{")],
		])("%s", (_, files) => {
			expect(loadProject(files)).toMatchObject({ ok: false, kind: "notAProject" });
		});
	});

	describe("fatal problems", () => {
		const ev = `events/${uuid(42)}.json`;

		it("a byte-order mark", () => {
			const file = base.find((f) => f.path === ev)!;
			const files = withFile(base, ev, new Uint8Array([0xef, 0xbb, 0xbf, ...file.bytes]));
			expect(problems(loadProject(files))).toEqual([{ code: "encoding", path: ev }]);
		});

		it("duplicate keys", () => {
			const files = withFile(base, ev, `{"uuid": "${uuid(42)}", "uuid": "${uuid(42)}"}`);
			expect(problems(loadProject(files))).toEqual([{ code: "json", path: ev }]);
		});

		it("an unknown field", () => {
			const files = editJson(base, ev, (v) => (v["colour"] = "red"));
			expect(problems(loadProject(files))).toEqual([{ code: "schema", path: ev }]);
		});

		it("an unknown type", () => {
			const files = editJson(base, ev, (v) => (v["type"] = "spaceship"));
			expect(problems(loadProject(files))).toEqual([{ code: "schema", path: ev }]);
		});

		it("an uppercase uuid", () => {
			const files = editJson(base, ev, (v) => (v["uuid"] = "ABCDEF00-0000-4000-8000-000000000042"));
			expect(problems(loadProject(files))).toEqual([{ code: "schema", path: ev }]);
		});

		it.each([
			["newer", { major: 0, minor: 1, patch: 0 }, /newer than 0\.0\.2/],
			["older pre-release", { major: 0, minor: 0, patch: 1 }, /no migration/],
			["0.0.8, with day numbers", { major: 0, minor: 0, patch: 8 }, /no migration/],
		])("a %s version", (_, version, message) => {
			const result = loadProject(editJson(base, ev, (v) => (v["version"] = version)));
			expect(problems(result)).toEqual([{ code: "version", path: ev }]);
			expect(result).toMatchObject({ problems: [{ message }] });
		});

		it("a duplicate uuid", () => {
			const copy = `events/${uuid(99)}.json`;
			const files = withFile(base, copy, new TextDecoder().decode(base.find((f) => f.path === ev)!.bytes));
			expect(problems(loadProject(files))).toEqual([{ code: "duplicateUuid", path: copy }]);
		});

		it.each([["events/notes.txt"], ["events/sub/x.json"], [`events/${uuid(42)}.md`]])("a stray file: %s", (path) => {
			expect(problems(loadProject(withFile(base, path, "x")))).toEqual([{ code: "strayFile", path }]);
		});

		it("an article body without its article", () => {
			const path = `articles/${uuid(29)}.md`;
			expect(problems(loadProject(withFile(base, path, "# Orphan\n")))).toEqual([{ code: "strayFile", path }]);
		});

		it("a missing root entity", () => {
			expect(problems(loadProject(withFile(base, "wiki.json", undefined)))).toEqual([{ code: "root", path: "wiki.json" }]);
		});

		it("a root entity whose uuid doesn't match project.json", () => {
			const files = editJson(base, "project.json", (v) => (v["settings"] = uuid(98)));
			expect(problems(loadProject(files))).toEqual([{ code: "root", path: "settings.json" }]);
		});

		it("a root file holding the wrong type", () => {
			const files = editJson(base, "settings.json", (v) => {
				for (const k of Object.keys(v)) if (!["uuid", "version"].includes(k)) delete v[k];
				Object.assign(v, { type: "wiki", home: uuid(20) });
			});
			expect(problems(loadProject(files))).toContainEqual({ code: "root", path: "settings.json" });
		});

		it("a second root entity in a typed folder", () => {
			const path = `events/${uuid(97)}.json`;
			const files = editJson(withFile(base, path, new TextDecoder().decode(base.find((f) => f.path === "settings.json")!.bytes)), path, (v) => {
				v["uuid"] = uuid(97);
			});
			expect(problems(loadProject(files))).toEqual([{ code: "root", path }]);
		});

		it("reports every problem, not only the first", () => {
			const files = withFile(withFile(base, "events/a.txt", "x"), "wiki.json", undefined);
			expect(problems(loadProject(files))).toHaveLength(2);
		});
	});

	describe("misplaced files still load", () => {
		it("in the wrong folder", () => {
			const from = `places/${uuid(80)}.json`;
			const to = `events/${uuid(80)}.json`;
			const file = base.find((f) => f.path === from)!;
			const result = loadProject(withFile(withFile(base, from, undefined), to, file.bytes));
			expect(result).toMatchObject({ ok: true, misplaced: [{ path: to, uuid: uuid(80) }] });
		});

		it("under the wrong name", () => {
			const from = `places/${uuid(80)}.json`;
			const to = `places/${uuid(88)}.json`;
			const file = base.find((f) => f.path === from)!;
			const result = loadProject(withFile(withFile(base, from, undefined), to, file.bytes));
			expect(result).toMatchObject({ ok: true, misplaced: [{ path: to, uuid: uuid(80) }] });
		});
	});
});
