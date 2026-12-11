// Live values as the user writes them, dotted paths such as astronomy.Sun.mass, and the
// references they are stored as (docs/wiki/live-values.md). Pure, so it is tested without
// a DOM.
import type { ValueEntity, ValueNamespace } from "@lorebat/protocol";

const NAMESPACES: ValueNamespace[] = ["astronomy", "calendar", "people", "events"];

export type PathOption =
	/** A step on the way: replaces what was typed, and completion carries on. */
	| { kind: "step"; path: string; detail: string }
	/** A whole path: writes the reference. */
	| { kind: "value"; path: string; detail: string; uuid: string; field: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const starts = (a: string, prefix: string) => a.toLowerCase().startsWith(prefix.toLowerCase());

/** What can follow `[[` as typed so far: namespaces, then entities, then their fields. */
export function completePath(typed: string, catalog: readonly ValueEntity[]): PathOption[] {
	if (typed === "") return [];
	const dot = typed.indexOf(".");
	if (dot < 0) {
		return NAMESPACES.filter((n) => starts(n, typed) && catalog.some((e) => e.namespace === n)).map((n) => ({ kind: "step", path: `${n}.`, detail: "values" }));
	}
	const namespace = typed.slice(0, dot), rest = typed.slice(dot + 1);
	const steps: PathOption[] = [], values: PathOption[] = [];
	for (const e of catalog) {
		if (!same(e.namespace, namespace)) continue;
		const path = `${e.namespace}.${e.name}.`;
		if (starts(rest, `${e.name}.`)) {
			const field = rest.slice(e.name.length + 1);
			for (const f of e.fields) {
				if (starts(f.field, field)) values.push({ kind: "value", path: path + f.field, detail: `${f.text ?? "no value"} · ${e.detail}`, uuid: e.uuid, field: f.field });
			}
		} else if (e.name.toLowerCase().includes(rest.toLowerCase())) steps.push({ kind: "step", path, detail: e.detail });
	}
	return [...values, ...steps];
}

/** The reference a whole typed path names, when exactly one entity answers to it. */
export function matchPath(path: string, catalog: readonly ValueEntity[]): { uuid: string; field: string } | null {
	const found = catalog.flatMap((e) => e.fields.filter((f) => same(`${e.namespace}.${e.name}.${f.field}`, path)).map((f) => ({ uuid: e.uuid, field: f.field })));
	return found.length === 1 ? found[0]! : null;
}
