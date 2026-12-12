// A viewport's utilities and which one is open (docs/app/utilities.md). Every viewport holds one,
// so none writes its own open/close bookkeeping.
import { check, hasToggle, offered, shownMode, type Utility, type UtilityMode, type UtilityPart } from "./utility.js";

export class UtilityHost {
	/** Set by the shell: called when the open utility or what it shows changed. */
	onChange: (() => void) | null = null;
	/** Set by the shell: called when only the open utility's heading or footer needs redrawing. */
	onUpdate: (() => void) | null = null;
	private current: string | null;
	private viewMode = false;
	private readonly tabs = new Map<string, UtilityMode>();

	constructor(
		readonly utilities: Utility[],
		initial: string | null = null,
	) {
		const problems = utilities.flatMap(check);
		if (problems.length > 0) throw new Error(`Malformed utilities: ${problems.join("; ")}`);
		this.current = initial;
		for (const u of utilities) u.bind?.(() => this.onUpdate?.());
	}

	get openId(): string | null {
		return this.current;
	}

	get open(): Utility | null {
		return this.utilities.find((u) => u.id === this.current) ?? null;
	}

	get isViewMode(): boolean {
		return this.viewMode;
	}

	/** The utilities the left column lists now. */
	listed(): Utility[] {
		return this.utilities.filter((u) => offered(u, this.viewMode));
	}

	/** Opens a utility, or closes the open one (null). Opening the open one again shows it afresh. */
	show(id: string | null, notify = true): void {
		const next = id === null ? null : (this.utilities.find((u) => u.id === id) ?? null);
		const was = this.open;
		if (was && was !== next) was.close?.();
		this.current = next?.id ?? null;
		next?.open?.();
		this.refreshPart();
		if (notify) this.onChange?.();
	}

	/** The viewport is left: the open utility closes but stays chosen, to open again on return. */
	suspend(): void {
		this.open?.close?.();
	}

	/** Closes the open utility without telling the shell (it is already redrawing). */
	closeQuietly(): void {
		this.show(null, false);
	}

	/** The app's mode changed. An editor left open in View Mode closes. */
	setViewMode(view: boolean): void {
		this.viewMode = view;
		const u = this.open;
		if (u && !offered(u, view)) this.show(null, false);
		else this.refreshPart();
	}

	tab(u: Utility): UtilityMode | undefined {
		return this.tabs.get(u.id);
	}

	setTab(u: Utility, tab: UtilityMode): void {
		this.tabs.set(u.id, tab);
		this.refreshPart();
		this.onChange?.();
	}

	/** The mode the open utility shows. */
	mode(u: Utility): UtilityMode {
		return shownMode(u, this.viewMode, this.tabs.get(u.id));
	}

	toggle(u: Utility): boolean {
		return hasToggle(u, this.viewMode);
	}

	part(u: Utility): UtilityPart | undefined {
		return this.mode(u) === "edit" ? u.edit : u.view;
	}

	/** After the project's data changed: the open utility redraws. */
	refresh(): void {
		this.open?.dataChanged?.();
		this.refreshPart();
	}

	/** After the shown instant changed. */
	timeChanged(): void {
		this.open?.timeChanged?.();
	}

	private refreshPart(): void {
		const u = this.open;
		if (u) this.part(u)?.refresh();
	}
}
