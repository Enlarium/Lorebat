// Canonical form: docs/format/specification.md#canonical-form.
//
// Key order comes from the schemas themselves: the header first (it is the first `allOf`
// member of every entity schema), then each schema's `properties` in order. Free maps
// (recurrence `overrides`) are sorted: numeric keys numerically, others by code point.
//
// The text is produced by a small writer rather than JSON.stringify, because JS objects
// always enumerate integer-like keys first, whatever order they were inserted in.
import { schemas } from "./schemas.gen.js";
import { encodeUtf8 } from "./decode.js";

type Schema = Record<string, unknown>;
/** A schema node, with the document it sits in. */
interface Node {
	node: Schema | boolean;
	/** `$id` of the schema document the node sits in, for resolving relative `$ref`s. */
	base: string;
}
/** Several nodes that all constrain one value, possibly from different documents. */
interface All {
	all: Node[];
}
type Located = Node | All;

const byId = new Map<string, Schema>(schemas.map((s) => [s["$id"] as string, s]));
const URI_BASE = "https://schemas.invalid/";

export class CanonicalError extends Error {
	override name = "CanonicalError";
}

/** Serializes an entity in canonical form, as UTF-8 bytes. */
export function serializeEntity(entity: Record<string, unknown>): Uint8Array {
	return encodeUtf8(canonicalText(entity));
}

/** Serializes an entity in canonical form, as text. */
export function canonicalText(entity: Record<string, unknown>): string {
	const type = entity["type"];
	if (typeof type !== "string") throw new CanonicalError("entity has no type");
	const root = byId.get(`entities/${type}.schema.json`);
	if (!root) throw new CanonicalError(`unknown entity type ${JSON.stringify(type)}`);
	return write(entity, { node: root, base: root["$id"] as string }, 0, "$") + "\n";
}

// ---------------------------------------------------------------------------
// Writer

function write(value: unknown, at: Located | undefined, depth: number, path: string): string {
	if (value === null) return "null";
	switch (typeof value) {
		case "boolean":
			return value ? "true" : "false";
		case "number":
			if (!Number.isSafeInteger(value)) throw new CanonicalError(`${path}: ${value} is not an integer`);
			return String(value);
		case "string":
			return JSON.stringify(value);
		case "object":
			break;
		default:
			throw new CanonicalError(`${path}: ${typeof value} can't be written as JSON`);
	}
	const indent = "\t".repeat(depth + 1);
	const close = "\t".repeat(depth);
	if (Array.isArray(value)) {
		if (value.length === 0) return "[]";
		const items = at ? itemsSchema(at, value) : undefined;
		const parts = value.map((v, i) => indent + write(v, items, depth + 1, `${path}[${i}]`));
		return `[\n${parts.join(",\n")}\n${close}]`;
	}
	const entries = orderedEntries(value as Record<string, unknown>, at, path);
	if (entries.length === 0) return "{}";
	const parts = entries.map(([k, v, s]) => `${indent}${JSON.stringify(k)}: ${write(v, s, depth + 1, `${path}.${k}`)}`);
	return `{\n${parts.join(",\n")}\n${close}}`;
}

// ---------------------------------------------------------------------------
// Key order

interface Shape {
	/** Known keys, in canonical order, with every schema that constrains each. */
	keys: Map<string, Node[]>;
	required: Set<string>;
	/** Schema for keys not in `keys`, if the object is a free map. */
	extra: Located | undefined;
	closed: boolean;
}

function orderedEntries(obj: Record<string, unknown>, at: Located | undefined, path: string): [string, unknown, Located | undefined][] {
	const present = Object.keys(obj).filter((k) => obj[k] !== undefined);
	if (!at) return present.sort(compareKeys).map((k) => [k, obj[k], undefined]);
	const shape = shapeOf(obj, at);
	const out: [string, unknown, Located | undefined][] = [];
	for (const [key, located] of shape.keys) {
		if (!present.includes(key)) continue;
		const v = obj[key];
		// An optional array with no elements is omitted.
		if (Array.isArray(v) && v.length === 0 && !shape.required.has(key)) continue;
		out.push([key, v, merge(located)]);
	}
	const unknown = present.filter((k) => !shape.keys.has(k)).sort(compareKeys);
	if (unknown.length > 0 && !shape.extra) {
		throw new CanonicalError(`${path}: unknown field ${JSON.stringify(unknown[0])}`);
	}
	for (const key of unknown) out.push([key, obj[key], shape.extra]);
	return out;
}

/** Numeric keys ascending numerically, then other keys by code point. */
function compareKeys(a: string, b: string): number {
	const na = /^(0|[1-9][0-9]*)$/.test(a);
	const nb = /^(0|[1-9][0-9]*)$/.test(b);
	if (na && nb) return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
	if (na !== nb) return na ? -1 : 1;
	return a < b ? -1 : a > b ? 1 : 0;
}

function shapeOf(value: unknown, at: Located): Shape {
	const shape: Shape = { keys: new Map(), required: new Set(), extra: undefined, closed: false };
	collect(value, at, shape);
	return shape;
}

function collect(value: unknown, at: Located, shape: Shape): void {
	if ("all" in at) {
		for (const n of at.all) collect(value, n, shape);
		return;
	}
	const r = resolve(at);
	if (typeof r.node === "boolean") return;
	const node = r.node;
	for (const member of (node["allOf"] as Schema[] | undefined) ?? []) collect(value, { node: member, base: r.base }, shape);
	const props = node["properties"] as Record<string, Schema> | undefined;
	for (const [key, sub] of Object.entries(props ?? {})) {
		const list = shape.keys.get(key);
		if (list) list.push({ node: sub, base: r.base });
		else shape.keys.set(key, [{ node: sub, base: r.base }]);
	}
	for (const key of (node["required"] as string[] | undefined) ?? []) shape.required.add(key);
	const additional = node["additionalProperties"];
	if (additional === false || node["unevaluatedProperties"] === false) shape.closed = true;
	if (typeof additional === "object" && additional !== null) shape.extra = { node: additional as Schema, base: r.base };
	for (const keyword of ["oneOf", "anyOf"] as const) {
		const branches = node[keyword] as Schema[] | undefined;
		if (!branches) continue;
		const branch = branches.find((b) => matches(value, { node: b, base: r.base }));
		if (branch) collect(value, { node: branch, base: r.base }, shape);
	}
}

/** Whether a value fits a branch closely enough to take its key order. */
function matches(value: unknown, at: Node): boolean {
	const r = resolve(at);
	if (typeof r.node === "boolean") return r.node;
	const node = r.node;
	const type = node["type"];
	if (type !== undefined && !typeMatches(value, type)) return false;
	if ("const" in node && node["const"] !== value) return false;
	if (Array.isArray(node["enum"]) && !(node["enum"] as unknown[]).includes(value)) return false;
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return type !== undefined || "const" in node || "enum" in node || !hasObjectKeywords(node);
	}
	const shape = shapeOf(value, r);
	const obj = value as Record<string, unknown>;
	for (const key of shape.required) if (!(key in obj)) return false;
	for (const [key, located] of shape.keys) {
		if (key in obj && !located.every((l) => scalarMatches(obj[key], l))) return false;
	}
	if (shape.closed && !shape.extra && Object.keys(obj).some((k) => !shape.keys.has(k))) return false;
	return true;
}

function hasObjectKeywords(node: Schema): boolean {
	return "properties" in node || "required" in node || "allOf" in node;
}

/** Checks only `const`, `enum` and `type`, which are what discriminate the format's branches. */
function scalarMatches(value: unknown, at: Node): boolean {
	const r = resolve(at);
	if (typeof r.node === "boolean") return r.node;
	const node = r.node;
	if ("const" in node && node["const"] !== value) return false;
	if (Array.isArray(node["enum"]) && !(node["enum"] as unknown[]).includes(value)) return false;
	if (node["type"] !== undefined && !typeMatches(value, node["type"])) return false;
	return true;
}

function typeMatches(value: unknown, type: unknown): boolean {
	const types = Array.isArray(type) ? type : [type];
	return types.some((t) => {
		switch (t) {
			case "null":
				return value === null;
			case "object":
				return typeof value === "object" && value !== null && !Array.isArray(value);
			case "array":
				return Array.isArray(value);
			case "integer":
				return Number.isInteger(value);
			case "number":
				return typeof value === "number";
			default:
				return typeof value === t;
		}
	});
}

/** The schema for the items of array `value`, following `$ref`, `allOf` and the matching `oneOf`/`anyOf` branch. */
function itemsSchema(at: Located, value: unknown[]): Located | undefined {
	const found: Node[] = [];
	const visit = (l: Located) => {
		if ("all" in l) return l.all.forEach(visit);
		const r = resolve(l);
		if (typeof r.node === "boolean") return;
		const node = r.node;
		const items = node["items"];
		if (typeof items === "object" && items !== null) found.push({ node: items as Schema, base: r.base });
		for (const member of (node["allOf"] as Schema[] | undefined) ?? []) visit({ node: member, base: r.base });
		for (const keyword of ["oneOf", "anyOf"] as const) {
			const branches = node[keyword] as Schema[] | undefined;
			const branch = branches?.find((b) => matches(value, { node: b, base: r.base }));
			if (branch) visit({ node: branch, base: r.base });
		}
	};
	visit(at);
	return merge(found);
}

/** Several schemas that constrain one key, as one. */
function merge(nodes: Node[]): Located | undefined {
	if (nodes.length <= 1) return nodes[0];
	return { all: nodes };
}

// ---------------------------------------------------------------------------
// $ref resolution

function resolve(at: Node): Node {
	let current = at;
	for (let guard = 0; guard < 64; guard++) {
		if (typeof current.node === "boolean") return current;
		const ref = current.node["$ref"];
		if (typeof ref !== "string") return current;
		current = lookup(ref, current.base);
	}
	throw new CanonicalError("$ref chain too long");
}

function lookup(ref: string, base: string): Node {
	const url = new URL(ref, URI_BASE + base);
	const docId = url.pathname.slice(1);
	const doc = byId.get(docId);
	if (!doc) throw new CanonicalError(`unresolved $ref ${ref} from ${base}`);
	let node: unknown = doc;
	const pointer = decodeURIComponent(url.hash.slice(1));
	if (pointer) {
		for (const part of pointer.split("/").slice(1)) {
			node = (node as Record<string, unknown>)[part.replaceAll("~1", "/").replaceAll("~0", "~")];
			if (node === undefined) throw new CanonicalError(`unresolved $ref ${ref} from ${base}`);
		}
	}
	return { node: node as Schema, base: docId };
}
