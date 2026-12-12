import { describe, expect, it } from "vitest";
import { UtilityHost } from "../src/utility/host.js";
import type { Utility } from "../src/utility/utility.js";

function fake(id: string, kind: Utility["kind"], log: string[]): Utility {
	const part = { element: {} as HTMLElement, refresh: () => void log.push(`refresh ${id}`) };
	return {
		id,
		label: id,
		kind,
		icon: () => ({}) as SVGSVGElement,
		...(kind === "editor" ? { edit: part } : { view: part }),
		open: () => void log.push(`open ${id}`),
		close: () => void log.push(`close ${id}`),
	};
}

describe("UtilityHost", () => {
	it("closes the old utility and opens the new one", () => {
		const log: string[] = [];
		const host = new UtilityHost([fake("a", "viewer", log), fake("b", "calculator", log)]);
		host.show("a");
		host.show("b");
		expect(log).toEqual(["open a", "refresh a", "close a", "open b", "refresh b"]);
		expect(host.openId).toBe("b");
	});

	it("closes an open editor in View Mode and lists none", () => {
		const log: string[] = [];
		const host = new UtilityHost([fake("e", "editor", log), fake("v", "viewer", log)], "e");
		host.setViewMode(true);
		expect(host.openId).toBeNull();
		expect(host.listed().map((u) => u.id)).toEqual(["v"]);
	});

	it("remembers each utility's tab", () => {
		const log: string[] = [];
		const both: Utility = { ...fake("i", "viewer", log), kind: "inspector", edit: { element: {} as HTMLElement, refresh() {} } };
		const host = new UtilityHost([both], "i");
		expect(host.mode(both)).toBe("edit");
		host.setTab(both, "view");
		expect(host.mode(both)).toBe("view");
		host.setViewMode(true);
		expect(host.mode(both)).toBe("view");
	});

	it("rejects a malformed utility", () => {
		expect(() => new UtilityHost([{ id: "x", label: "x", kind: "editor", icon: () => ({}) as SVGSVGElement }])).toThrow(/Malformed/);
	});

	it("suspends without forgetting which is open", () => {
		const log: string[] = [];
		const host = new UtilityHost([fake("a", "viewer", log)], "a");
		host.suspend();
		expect(host.openId).toBe("a");
		expect(log).toEqual(["close a"]);
	});
});
