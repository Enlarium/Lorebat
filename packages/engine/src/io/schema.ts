// Validation of entity files against the bundled schemas.
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import { schemas } from "./schemas.gen.js";

let ajv: Ajv2020 | undefined;
const validators = new Map<string, ValidateFunction>();

function getAjv(): Ajv2020 {
	ajv ??= new Ajv2020({
		schemas: [...schemas],
		allErrors: false,
		allowUnionTypes: true,
		// `format: "uuid"` is backed by a `pattern` in the same schema.
		validateFormats: false,
	});
	return ajv;
}

function getValidator(type: string): ValidateFunction | undefined {
	let v = validators.get(type);
	if (!v) {
		v = getAjv().getSchema(`entities/${type}.schema.json`);
		if (v) validators.set(type, v);
	}
	return v;
}

export type SchemaResult = { ok: true } | { ok: false; message: string };

/**
 * Validates an entity against the schema for its header `type`. This is equivalent to
 * validating against `entity.schema.json`, whose `oneOf` picks the same schema, but it
 * reports the error from the right branch.
 */
export function validateEntity(value: unknown): SchemaResult {
	const type = typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>)["type"] : undefined;
	const validate = typeof type === "string" && /^[a-z]+$/.test(type) ? getValidator(type) : undefined;
	if (!validate) return { ok: false, message: `fails its schema: unknown type ${JSON.stringify(type)}` };
	if (validate(value)) return { ok: true };
	return { ok: false, message: describe(validate.errors ?? []) };
}

/** Looks up a schema by `$id`, for the canonical serializer. */
export function schemaById(id: string): Record<string, unknown> | undefined {
	return schemas.find((s) => s["$id"] === id);
}

function describe(errors: ErrorObject[]): string {
	const first = errors[0];
	if (!first) return "fails its schema";
	const where = first.instancePath === "" ? "the file" : first.instancePath;
	return `fails its schema: ${where} ${first.message ?? "is invalid"}`;
}

/** Validates a value against a schema by `$id`, such as `objects/filter-expr.schema.json`. */
export function validateFragment(id: string, value: unknown): SchemaResult {
	const validate = getAjv().getSchema(id);
	if (!validate) return { ok: false, message: `has no schema ${id}` };
	if (validate(value)) return { ok: true };
	return { ok: false, message: describe(validate.errors ?? []) };
}
