// The Person inspector: who the tree is rooted at. Its View part reads them; its Edit part adds
// people and relationships (docs/requirements/family-tree.md). Adding a relationship fills a form
// in the part and commits from the frame's footer.
import type { EngineClient } from "@lorebat/client";
import type { FamilyTree, PageRef, Uuid } from "@lorebat/protocol";
import { clear, h } from "../dom.js";
import { run } from "../commands.js";
import { field, select } from "../ui/form.js";
import { entityPicker, type EntityChoice } from "../ui/entity-picker.js";
import { empty, note } from "../ui/message.js";
import { wikiAction } from "../ui/link.js";
import { promptDialog } from "../ui/dialog.js";
import { viewerIcon } from "../icons.js";
import type { Utility, UtilityAction, UtilityMode, UtilityPart } from "../utility/utility.js";

export const LIFE_LABEL: Record<FamilyTree["people"][number]["life"], string> = { alive: "", unborn: "not yet born", dead: "dead", maybe: "may not be alive" };

export interface PersonHost {
	readonly client: EngineClient;
	tree(): FamilyTree | null;
	people(): PageRef[];
	/** Roots the tree at a person. */
	select(id: Uuid): void;
}

type How = "married" | "dating" | "betrothed" | "parentOf" | "childOf";
type Nature = "biological" | "adoptive" | "other";

export class PersonInspector implements Utility {
	readonly id = "person";
	readonly label = "Person";
	readonly kind = "inspector" as const;
	readonly commit = "live" as const;
	readonly icon = viewerIcon;
	private readonly viewEl = h("div", { class: "person-panel" });
	private readonly editEl = h("div", { class: "person-panel" });
	readonly view: UtilityPart = { element: this.viewEl, refresh: () => this.render() };
	readonly edit: UtilityPart = { element: this.editEl, refresh: () => this.render() };
	private adding = false;
	/** The root the open relationship form is for. */
	private formRoot: Uuid | null = null;
	private choice: EntityChoice | null = null;
	private how: How = "married";
	private nature: Nature = "biological";
	private update: () => void = () => undefined;

	constructor(private readonly host: PersonHost) {}

	bind(update: () => void): void {
		this.update = update;
	}

	private root(): FamilyTree["people"][number] | undefined {
		const t = this.host.tree();
		return t?.people.find((x) => x.id === t.root);
	}

	subject(): string | null {
		return this.root()?.name ?? null;
	}

	actions(mode: UtilityMode): UtilityAction[] {
		const p = this.root();
		if (!p) return [];
		const link = wikiAction(p.id, "Open in wiki");
		if (mode === "view") return [link];
		if (this.adding) return [{ label: "Add", style: "primary", disabled: this.choice === null, run: () => this.addRelationship(p.id) }, { label: "Cancel", run: () => this.toggleAdding() }, link];
		return [{ label: "Add person", run: () => this.addPerson() }, { label: "Add relationship", run: () => this.toggleAdding() }, link];
	}

	/** Draws both parts. A form open for this root keeps what was typed. */
	private render(): void {
		const p = this.root();
		if (!p) {
			clear(this.viewEl, empty("No one is selected."));
			clear(this.editEl, empty("No one is selected."));
			return this.update();
		}
		clear(this.viewEl, h("p", null, LIFE_LABEL[p.life] || "Alive"));
		const kept = this.adding && this.formRoot === p.id && this.editEl.querySelector(".ft-add");
		clear(this.editEl, h("p", null, LIFE_LABEL[p.life] || "Alive"), kept || (this.adding ? this.relationshipForm(p.id, p.name) : null));
		this.update();
	}

	private toggleAdding(): void {
		this.adding = !this.adding;
		this.choice = null;
		this.formRoot = null;
		this.render();
	}

	/** A new person, not yet related to anyone, who becomes the root. */
	private async addPerson(): Promise<void> {
		const name = await promptDialog("Name of the new person:", "Name");
		if (!name) return;
		const r = await run(this.host.client, "person.create", { name });
		if (r.status === "committed" && r.created[0]) this.host.select(r.created[0]);
	}

	/** Relates the root to someone chosen from a list, or to a new person made on the spot. */
	private relationshipForm(root: Uuid, rootName: string): HTMLElement {
		this.formRoot = root;
		this.how = "married";
		this.nature = "biological";
		const natureField = field("Nature", select([["biological", "Biological"], ["adoptive", "Adoptive"], ["other", "Other"]] as const, this.nature, (v) => (this.nature = v)));
		const sync = () => (natureField.hidden = this.how !== "parentOf" && this.how !== "childOf");
		const howSelect = select(
			[["married", "Married to"], ["dating", "Dating"], ["betrothed", "Betrothed to"], ["parentOf", `${rootName} is a parent of`], ["childOf", `${rootName} is a child of`]] as const,
			this.how,
			(v) => {
				this.how = v;
				sync();
			},
		);
		sync();
		const picker = entityPicker({
			options: this.host.people().filter((x) => x.id !== root),
			newLabel: "New person…",
			newPlaceholder: "Name of the new person",
			onChange: (c) => {
				this.choice = c;
				this.update();
			},
		});
		return h("div", { class: "ft-add" }, h("h3", null, "Add relationship"), field("Relationship", howSelect), field("With", picker), natureField, note("Its start is a new event with an unknown time. Set it on the timeline."));
	}

	private async addRelationship(root: Uuid): Promise<void> {
		const c = this.choice;
		if (!c) return;
		let who: string;
		if ("create" in c) {
			const made = await run(this.host.client, "person.create", { name: c.create });
			if (made.status !== "committed" || !made.created[0]) return;
			who = made.created[0];
		} else who = c.id;
		const how = this.how;
		const nature = this.nature;
		const r = await run(
			this.host.client,
			"relationship.create",
			how === "parentOf" ? { kind: "parent", parent: root, child: who, nature } : how === "childOf" ? { kind: "parent", parent: who, child: root, nature } : { kind: how, people: [root, who] },
		);
		if (r.status === "committed") {
			this.adding = false;
			this.formRoot = null;
			this.render();
		}
	}
}
