// The frame around the open utility, in the right column: a header with the title, the View/Edit
// toggle and ×; the content; and a footer with Save, Revert, Delete and the utility's own actions.
// Every utility is drawn by this one class, so a change here changes them all.
import { clear, h } from "../dom.js";
import { closeIcon } from "../icons.js";
import { confirmDialog } from "../ui/dialog.js";
import { footerOf, isEmpty, type Utility, type UtilityAction, type UtilityMode } from "./utility.js";
import type { UtilityHost } from "./host.js";

export class UtilityFrame {
	private readonly title = h("h2", { class: "utility-title" });
	private readonly viewBtn = h("button", { type: "button", onclick: () => this.pick("view") }, "View");
	private readonly editBtn = h("button", { type: "button", onclick: () => this.pick("edit") }, "Edit");
	private readonly toggle = h("div", { class: "segmented utility-toggle", role: "group", "aria-label": "View or edit" }, this.viewBtn, this.editBtn);
	private readonly closeBtn = h("button", { type: "button", class: "utility-close", title: "Close", "aria-label": "Close", onclick: () => this.onClose() }, closeIcon());
	private readonly head = h("header", { class: "utility-head" }, this.title, this.toggle, this.closeBtn);
	private readonly subject = h("h3", { class: "utility-subject", hidden: true });
	private readonly content = h("div", { class: "utility-content" });
	private readonly body = h("div", { class: "utility-body" }, this.subject, this.content);
	private readonly foot = h("footer", { class: "utility-foot", hidden: true });
	readonly element = h("div", { class: "utility" }, this.head, this.body, this.foot);
	private shown: { utility: string; mode: UtilityMode } | null = null;
	private pending = false;

	/** The open viewport's utilities, set by each `render`. */
	private host: UtilityHost | null = null;

	constructor(private readonly onClose: () => void) {
		// Fields report changes by bubbling, so the footer follows what is typed.
		for (const type of ["input", "change"]) this.body.addEventListener(type, () => this.soon());
	}

	/** The scrolling content area. */
	get scroller(): HTMLElement {
		return this.body;
	}

	/** Draws the viewport's open utility, or nothing when none is open. */
	render(host: UtilityHost): void {
		this.host = host;
		const u = host.open;
		if (!u) {
			this.shown = null;
			this.content.replaceChildren();
			return;
		}
		const mode = host.mode(u);
		const part = host.part(u);
		this.title.textContent = u.label;
		this.title.prepend(u.icon());
		this.toggle.hidden = !host.toggle(u);
		this.viewBtn.setAttribute("aria-pressed", String(mode === "view"));
		this.editBtn.setAttribute("aria-pressed", String(mode === "edit"));
		this.element.dataset["kind"] = u.kind;
		this.element.dataset["mode"] = mode;
		// Only moved when it changes: moving a focused element would take its focus.
		if (part && this.content.firstChild !== part.element) this.content.replaceChildren(part.element);
		this.shown = { utility: u.id, mode };
		this.update();
	}

	/** Redraws the heading and footer from the utility's state. */
	update(): void {
		const host = this.host;
		const u = host?.open;
		if (!host || !u) return;
		const mode = host.mode(u);
		const subject = u.subject?.(mode) ?? null;
		this.subject.hidden = subject === null || subject === "";
		this.subject.textContent = subject ?? "";
		const f = footerOf(u, mode);
		this.foot.hidden = isEmpty(f);
		const buttons: (Node | null)[] = [];
		if (f.save) buttons.push(h("button", { type: "button", class: "primary", disabled: f.save.disabled, onclick: () => void this.save(u) }, "Save"));
		if (f.revert) buttons.push(h("button", { type: "button", disabled: f.revert.disabled, onclick: () => u.revert?.() }, "Revert"));
		// What a button does is looked up when it is clicked: the footer is only rebuilt when its
		// labels change, so a closure made now could be for an event or body no longer selected.
		f.actions.forEach((a, i) => buttons.push(this.actionNode(a, () => u.actions?.(mode)[i])));
		if (f.remove) buttons.push(h("button", { type: "button", class: "danger", onclick: () => void this.remove(u) }, f.remove.label));
		// Rebuilt only when what it shows changed, so a focused button keeps focus while typing.
		const key = JSON.stringify([f.save, f.revert, f.actions.map((a) => [a.label, a.href, a.style, a.disabled]), f.remove?.label, f.message]);
		if (this.foot.dataset["key"] !== key) {
			this.foot.dataset["key"] = key;
			clear(this.foot, f.message ? h("p", { class: "hint validity" }, f.message) : null, h("div", { class: "utility-actions" }, buttons));
		}
	}

	private actionNode(a: UtilityAction, current: () => UtilityAction | undefined): Node {
		const cls = a.style === "primary" ? "primary" : a.style === "danger" ? "danger" : a.style === "link" ? "link" : "";
		if (a.href !== undefined) return h("a", { href: a.href, class: `button ${cls}`.trim() }, a.label);
		return h("button", { type: "button", class: cls || undefined, disabled: a.disabled, onclick: () => void current()?.run?.() }, a.label);
	}

	private async save(u: Utility): Promise<void> {
		await u.save?.();
		this.update();
	}

	private async remove(u: Utility): Promise<void> {
		const r = u.remove?.();
		if (!r) return;
		if (r.confirm && !(await confirmDialog(r.confirm))) return;
		await r.run();
		this.update();
	}

	private pick(tab: UtilityMode): void {
		const u = this.host?.open;
		if (u) this.host?.setTab(u, tab);
	}

	private soon(): void {
		if (this.pending) return;
		this.pending = true;
		queueMicrotask(() => {
			this.pending = false;
			this.update();
		});
	}

	/** Whether the same utility in the same mode is shown, so the shell can keep its scroll position. */
	showing(): string | null {
		return this.shown ? `${this.shown.utility}/${this.shown.mode}` : null;
	}
}
