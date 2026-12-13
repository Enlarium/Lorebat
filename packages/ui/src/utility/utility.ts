// The utility: the one type behind every inspector, editor, viewer and calculator
// (docs/app/utilities.md). A utility supplies content and says what it can do; the frame
// (frame.ts) draws everything around it, the same way for all of them.

/** How a utility is listed in the left column, and what it can do. */
export type UtilityKind = "inspector" | "editor" | "viewer" | "calculator";

/** Which part of a utility is shown. */
export type UtilityMode = "view" | "edit";

/** The content of one mode. `refresh` draws it, and is called when it is shown and when data changes. */
export interface UtilityPart {
	readonly element: HTMLElement;
	refresh(): void;
}

/** A button in the footer, or a link when it has an `href`. */
export interface UtilityAction {
	label: string;
	run?(): void | Promise<void>;
	href?: string;
	style?: "primary" | "danger" | "link";
	disabled?: boolean;
}

/** What a draft-committing utility reports, to enable Save and Revert. */
export interface UtilityState {
	dirty: boolean;
	valid: boolean;
	/** Why it can't be saved, shown beside the buttons. */
	message?: string;
}

/** Delete, as the footer offers it. */
export interface UtilityRemove {
	label: string;
	/** Asked first; null or absent: not asked. */
	confirm?: string | null;
	run(): Promise<void>;
}

export interface Utility {
	readonly id: string;
	readonly label: string;
	readonly kind: UtilityKind;
	icon(): SVGSVGElement;
	/** Shown in View Mode, and on the View tab. */
	readonly view?: UtilityPart;
	/** Shown in Edit Mode, and on the Edit tab. */
	readonly edit?: UtilityPart;
	/**
	 * How the edit part commits. "live": each field commits as it changes, so there is no Save or
	 * Revert. "draft": a draft is kept until Save. Default "live".
	 */
	readonly commit?: "live" | "draft";
	/** The tab an inspector with both parts opens on in Edit Mode. Default "edit". */
	readonly defaultTab?: UtilityMode;
	/** What the open thing is called, shown above the content (the event's name, say). */
	subject?(mode: UtilityMode): string | null;
	/** Extra footer buttons: links out, clearing a selection. */
	actions?(mode: UtilityMode): UtilityAction[];
	/** The draft's state, for draft-committing utilities. */
	state?(): UtilityState;
	/** Saves the draft; false if it couldn't be. */
	save?(): Promise<boolean> | boolean;
	revert?(): void;
	/** Delete, or null when there is nothing to delete now. */
	remove?(): UtilityRemove | null;
	/** Called once by the host, with a function that redraws the frame's heading and footer after the utility's own state changed. */
	bind?(update: () => void): void;
	/** Opened or shown again, in the right column. */
	open?(): void;
	/** Closed, or another utility opened. */
	close?(): void;
	/** After the project's data changed, besides the open part's own `refresh`. */
	dataChanged?(): void;
	/** After the shown instant changed, for those that follow it. */
	timeChanged?(): void;
}

/** What each kind may have: which parts, and whether View Mode offers it. */
export const KIND_RULES: Record<UtilityKind, { view: boolean; edit: boolean; inViewMode: boolean }> = {
	inspector: { view: true, edit: true, inViewMode: true },
	editor: { view: false, edit: true, inViewMode: false },
	viewer: { view: true, edit: false, inViewMode: true },
	// A calculator's inputs never touch the project, so it is not "editing".
	calculator: { view: true, edit: false, inViewMode: true },
};

/** The problems with a utility's parts for its kind: empty when it is well formed. */
export function check(u: Utility): string[] {
	const rules = KIND_RULES[u.kind];
	const out: string[] = [];
	if (rules.view && !u.view) out.push(`${u.id}: ${u.kind} needs a view part`);
	if (!rules.view && u.view) out.push(`${u.id}: ${u.kind} has no view part`);
	if (!rules.edit && u.edit) out.push(`${u.id}: ${u.kind} has no edit part`);
	if (u.kind === "editor" && !u.edit) out.push(`${u.id}: editor needs an edit part`);
	return out;
}

/** Whether the left column offers the utility. */
export function offered(u: Utility, viewMode: boolean): boolean {
	return !viewMode || KIND_RULES[u.kind].inViewMode;
}

/** Whether the header has a View/Edit toggle: an inspector with both parts, in Edit Mode. */
export function hasToggle(u: Utility, viewMode: boolean): boolean {
	return !viewMode && u.kind === "inspector" && u.view !== undefined && u.edit !== undefined;
}

/** The mode shown, given the app's mode and the utility's own tab. */
export function shownMode(u: Utility, viewMode: boolean, tab: UtilityMode | undefined): UtilityMode {
	if (u.kind === "editor") return "edit";
	if (viewMode || !u.edit) return "view";
	if (!u.view) return "edit";
	return tab ?? u.defaultTab ?? "edit";
}

/** The buttons the footer shows, from what the utility declares. */
export interface Footer {
	actions: UtilityAction[];
	save: { disabled: boolean } | null;
	revert: { disabled: boolean } | null;
	remove: UtilityRemove | null;
	message: string;
}

export function footerOf(u: Utility, mode: UtilityMode): Footer {
	const actions = u.actions?.(mode) ?? [];
	if (mode === "view") return { actions, save: null, revert: null, remove: null, message: "" };
	const draft = u.commit === "draft" && u.state !== undefined;
	const s = draft ? u.state!() : null;
	return {
		actions,
		save: draft && u.save ? { disabled: !s!.dirty || !s!.valid } : null,
		revert: draft && u.revert ? { disabled: !s!.dirty } : null,
		remove: u.remove?.() ?? null,
		message: s && !s.valid ? (s.message ?? "") : "",
	};
}

/** True when the footer has nothing to show. */
export function isEmpty(f: Footer): boolean {
	return f.actions.length === 0 && !f.save && !f.revert && !f.remove && f.message === "";
}
