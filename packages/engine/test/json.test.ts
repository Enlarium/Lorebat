import { describe, expect, it } from "vitest";
import { JsonError, parseJson } from "../src/io/json.js";

describe("parseJson", () => {
	it("parses every JSON value", () => {
		expect(parseJson(' {"a": [1, -2.5e3, true, false, null, "x\\n\\u00e9\\/"], "b": {}} ')).toEqual({
			a: [1, -2500, true, false, null, "x\né/"],
			b: {},
		});
	});

	it("rejects duplicate keys, with their position", () => {
		expect(() => parseJson('{\n\t"a": 1,\n\t"a": 2\n}')).toThrowError(/duplicate key "a" at line 3, column 2/);
	});

	it("rejects duplicate keys in nested objects", () => {
		expect(() => parseJson('{"a": [{"b": 1, "b": 1}]}')).toThrowError(JsonError);
	});

	it("stores __proto__ as an ordinary key", () => {
		const v = parseJson('{"__proto__": {"polluted": true}}') as Record<string, unknown>;
		expect(Object.keys(v)).toEqual(["__proto__"]);
		expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
		expect(Object.getPrototypeOf(v)).toBe(Object.prototype);
	});

	it.each([
		["trailing comma in object", '{"a": 1,}'],
		["trailing comma in array", "[1,]"],
		["leading zero", "01"],
		["bare fraction", ".5"],
		["plus sign", "+1"],
		["single quotes", "'a'"],
		["unescaped control character", '"a\tb"'],
		["invalid escape", '"\\x"'],
		["short unicode escape", '"\\u12"'],
		["content after the value", "{} {}"],
		["comment", "{} // no"],
		["NaN", "NaN"],
		["empty input", ""],
		["unterminated string", '"abc'],
		["unterminated object", '{"a": 1'],
	])("rejects %s", (_, input) => {
		expect(() => parseJson(input)).toThrowError(JsonError);
	});
});
