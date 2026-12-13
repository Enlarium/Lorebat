// Links to prefilled GitHub issue forms (.github/ISSUE_TEMPLATE). Issues are public,
// so the prefill never includes anything from the project: no names, ids or search text.
import { h } from "./dom.js";
import { externalLinkIcon } from "./icons.js";

/** The app version and the commit this build was made from; set in vite.config.ts. */
declare const __VERSION__: string;
declare const __BUILD__: string;

const NEW_ISSUE = "https://github.com/Enlarium/Lorebat/issues/new";

export type IssueKind = "bug" | "feature";
export type FeedbackView = "start" | "wiki" | "timeline" | "astronomy" | "familyTree";

export interface FeedbackContext {
	build: string;
	view: FeedbackView;
	mode?: "View" | "Edit";
	userAgent: string;
}

export function issueUrl(kind: IssueKind, context: FeedbackContext): string {
	const environment = [
		`Build: ${context.build}`,
		`Screen: ${context.view}`,
		context.mode && `Mode: ${context.mode}`,
		kind === "bug" && `Browser: ${context.userAgent}`,
	]
		.filter(Boolean)
		.join("\n");
	const template = kind === "bug" ? "bug_report.yml" : "feature_request.yml";
	return `${NEW_ISSUE}?${new URLSearchParams({ template, environment })}`;
}

/** The version, the license notices, and the "Report a bug" and "Request a feature" links. Call update() when the screen or mode changes. */
export function feedbackLinks(): { element: HTMLElement; update(view: FeedbackView, mode?: "View" | "Edit"): void } {
	const link = (label: string) => h("a", { target: "_blank", rel: "noopener noreferrer", title: "Opens GitHub in a new tab" }, `${label} `, externalLinkIcon());
	const bug = link("Report a bug");
	const feature = link("Request a feature");
	const update = (view: FeedbackView, mode?: "View" | "Edit"): void => {
		const context: FeedbackContext = { build: `${__VERSION__} (${__BUILD__})`, view, userAgent: navigator.userAgent, ...(mode && { mode }) };
		bug.href = issueUrl("bug", context);
		feature.href = issueUrl("feature", context);
	};
	const version = h("span", { title: `Build ${__BUILD__}` }, `Lorebat ${__VERSION__}`);
	const licenses = h("a", { href: "/third-party-notices.txt", target: "_blank", rel: "noopener" }, "Licenses");
	return { element: h("span", { class: "feedback-links" }, version, licenses, bug, feature), update };
}
