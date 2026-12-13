import { describe, expect, it } from "vitest";
import { check, footerOf, hasToggle, isEmpty, offered, shownMode, type Utility } from "../src/utility/utility.js";

const part = { element: {} as HTMLElement, refresh() {} };
const icon = () => ({}) as SVGSVGElement;
const make = (o: Partial<Utility> & Pick<Utility, "kind">): Utility => ({ id: "u", label: "U", icon, ...o });

describe("kinds", () => {
	it("offers editors only in Edit Mode", () => {
		const editor = make({ kind: "editor", edit: part });
		expect(offered(editor, false)).toBe(true);
		expect(offered(editor, true)).toBe(false);
		for (const kind of ["inspector", "viewer", "calculator"] as const) expect(offered(make({ kind }), true)).toBe(true);
	});

	it("rejects parts a kind does not have", () => {
		expect(check(make({ kind: "editor", edit: part, view: part }))).toHaveLength(1);
		expect(check(make({ kind: "viewer", view: part, edit: part }))).toHaveLength(1);
		expect(check(make({ kind: "calculator" }))).toHaveLength(1);
		expect(check(make({ kind: "editor" }))).toHaveLength(1);
		expect(check(make({ kind: "inspector", view: part, edit: part }))).toEqual([]);
	});
});

describe("toggle and mode", () => {
	const both = make({ kind: "inspector", view: part, edit: part });
	it("shows the toggle for an inspector with both parts, in Edit Mode only", () => {
		expect(hasToggle(both, false)).toBe(true);
		expect(hasToggle(both, true)).toBe(false);
		expect(hasToggle(make({ kind: "inspector", view: part }), false)).toBe(false);
		expect(hasToggle(make({ kind: "editor", edit: part }), false)).toBe(false);
		expect(hasToggle(make({ kind: "calculator", view: part }), false)).toBe(false);
	});

	it("shows the view part in View Mode whatever the tab", () => {
		expect(shownMode(both, true, "edit")).toBe("view");
	});

	it("uses the remembered tab, then the default, in Edit Mode", () => {
		expect(shownMode(both, false, undefined)).toBe("edit");
		expect(shownMode({ ...both, defaultTab: "view" }, false, undefined)).toBe("view");
		expect(shownMode({ ...both, defaultTab: "view" }, false, "edit")).toBe("edit");
	});

	it("always edits an editor and always views a viewer", () => {
		expect(shownMode(make({ kind: "editor", edit: part }), false, "view")).toBe("edit");
		expect(shownMode(make({ kind: "viewer", view: part }), false, "edit")).toBe("view");
	});
});

describe("footer", () => {
	it("enables Save and Revert from the draft's state", () => {
		const draft = (state: { dirty: boolean; valid: boolean }) => make({ kind: "editor", edit: part, commit: "draft", state: () => state, save: () => true, revert() {} });
		expect(footerOf(draft({ dirty: false, valid: true }), "edit")).toMatchObject({ save: { disabled: true }, revert: { disabled: true } });
		expect(footerOf(draft({ dirty: true, valid: true }), "edit")).toMatchObject({ save: { disabled: false }, revert: { disabled: false } });
		expect(footerOf(draft({ dirty: true, valid: false }), "edit")).toMatchObject({ save: { disabled: true }, revert: { disabled: false } });
	});

	it("has no Save or Revert for a live utility, or in the view part", () => {
		const live = make({ kind: "inspector", view: part, edit: part, commit: "live", remove: () => ({ label: "Delete", run: async () => {} }) });
		const f = footerOf(live, "edit");
		expect(f.save).toBeNull();
		expect(f.revert).toBeNull();
		expect(f.remove?.label).toBe("Delete");
		expect(isEmpty(footerOf(live, "view"))).toBe(true);
	});

	it("keeps the utility's own actions in both modes", () => {
		const u = make({ kind: "inspector", view: part, edit: part, actions: () => [{ label: "Open", href: "#/p/1" }] });
		expect(footerOf(u, "view").actions).toHaveLength(1);
		expect(isEmpty(footerOf(u, "edit"))).toBe(false);
	});
});
