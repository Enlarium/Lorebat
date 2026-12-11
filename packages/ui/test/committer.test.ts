import { describe, expect, it } from "vitest";
import { createCommitter } from "../src/wiki/committer.js";

describe("the editor's commits", () => {
	it("carry on after one throws, and send the unsent text again", async () => {
		let text = "";
		let broken = true;
		const sent: string[] = [];
		const errors: unknown[] = [];
		const c = createCommitter(
			"",
			() => text,
			async (body) => {
				if (broken) throw new Error("boom");
				sent.push(body);
			},
			(e) => e && errors.push(e),
		);
		text = "one";
		expect(await c.commit()).toBe(false);
		expect(errors).toHaveLength(1);
		expect(c.pending()).toBe(true);
		broken = false;
		expect(await c.commit()).toBe(true);
		expect(c.pending()).toBe(false);
		text = "two";
		expect(await c.commit()).toBe(true);
		expect(sent).toEqual(["one", "two"]);
	});
});
