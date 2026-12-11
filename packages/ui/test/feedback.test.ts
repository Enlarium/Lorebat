import { describe, expect, it } from "vitest";
import { issueUrl, type FeedbackContext } from "../src/feedback.js";

const context: FeedbackContext = { build: "abc1234", view: "timeline", mode: "Edit", userAgent: "TestBrowser/1.0 (A & B)" };
const params = (url: string) => new URL(url).searchParams;

describe("issueUrl", () => {
	it("prefills the bug form, including the browser", () => {
		const url = issueUrl("bug", context);
		expect(url.startsWith("https://github.com/Enlarium/Lorebat/issues/new?")).toBe(true);
		expect(params(url).get("template")).toBe("bug_report.yml");
		expect(params(url).get("environment")).toBe("Build: abc1234\nScreen: timeline\nMode: Edit\nBrowser: TestBrowser/1.0 (A & B)");
	});

	it("leaves the browser out of feature requests", () => {
		const url = issueUrl("feature", context);
		expect(params(url).get("template")).toBe("feature_request.yml");
		expect(params(url).get("environment")).toBe("Build: abc1234\nScreen: timeline\nMode: Edit");
	});

	it("omits the mode when there is none", () => {
		const url = issueUrl("feature", { build: "dev", view: "start", userAgent: "x" });
		expect(params(url).get("environment")).toBe("Build: dev\nScreen: start");
	});
});
