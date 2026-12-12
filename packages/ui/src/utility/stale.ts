// Redrawing a panel when its data changes, without taking the text from under the user's cursor.
// A change that arrives while a field in the panel has focus waits until focus leaves it.

export class StaleGuard {
	private stale = false;

	/** `render` redraws the panel; `typing` says whether the focused element is one being typed in. */
	constructor(
		private readonly element: HTMLElement,
		private readonly render: () => void,
		private readonly typing: (active: Element | null) => boolean = (a) => a?.matches("input, select, textarea") ?? false,
	) {
		element.addEventListener("focusout", (e) => {
			if (this.stale && !element.contains(e.relatedTarget as Node | null)) {
				this.stale = false;
				this.render();
			}
		});
	}

	/** Redraws now, or once focus leaves if the user is typing here. `force` redraws regardless. Returns whether it drew. */
	request(force = false): boolean {
		if (!force && this.element.contains(document.activeElement) && this.typing(document.activeElement)) {
			this.stale = true;
			return false;
		}
		this.stale = false;
		this.render();
		return true;
	}

	/** Forgets a wait, for a redraw made another way. */
	clear(): void {
		this.stale = false;
	}

	get waiting(): boolean {
		return this.stale;
	}
}
