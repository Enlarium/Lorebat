// A strict RFC 8259 JSON parser that also rejects duplicate keys.
// JSON.parse silently keeps the last of two equal keys; the format makes them invalid
// (docs/format/specification.md#entity-files), so entity files are parsed here instead.

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export class JsonError extends Error {
	constructor(
		message: string,
		readonly line: number,
		readonly column: number,
	) {
		super(`${message} at line ${line}, column ${column}`);
		this.name = "JsonError";
	}
}

const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;

export function parseJson(text: string): JsonValue {
	return new Parser(text).parseDocument();
}

class Parser {
	private pos = 0;

	constructor(private readonly text: string) {}

	parseDocument(): JsonValue {
		this.skipWhitespace();
		const value = this.parseValue();
		this.skipWhitespace();
		if (this.pos < this.text.length) this.fail("unexpected content after the value");
		return value;
	}

	private parseValue(): JsonValue {
		const c = this.text[this.pos];
		switch (c) {
			case "{":
				return this.parseObject();
			case "[":
				return this.parseArray();
			case '"':
				return this.parseString();
			case "t":
				return this.parseLiteral("true", true);
			case "f":
				return this.parseLiteral("false", false);
			case "n":
				return this.parseLiteral("null", null);
			default:
				if (c === "-" || (c !== undefined && c >= "0" && c <= "9")) return this.parseNumber();
				return this.fail(c === undefined ? "unexpected end of input" : `unexpected character ${JSON.stringify(c)}`);
		}
	}

	private parseObject(): { [key: string]: JsonValue } {
		const result: { [key: string]: JsonValue } = {};
		const seen = new Set<string>();
		this.pos++; // {
		this.skipWhitespace();
		if (this.text[this.pos] === "}") {
			this.pos++;
			return result;
		}
		for (;;) {
			this.skipWhitespace();
			if (this.text[this.pos] !== '"') this.fail("expected a string key");
			const keyPos = this.pos;
			const key = this.parseString();
			if (seen.has(key)) this.fail(`duplicate key ${JSON.stringify(key)}`, keyPos);
			seen.add(key);
			this.skipWhitespace();
			this.expect(":");
			this.skipWhitespace();
			// defineProperty, so a key such as "__proto__" is stored as data, not as the prototype.
			Object.defineProperty(result, key, {
				value: this.parseValue(),
				enumerable: true,
				writable: true,
				configurable: true,
			});
			this.skipWhitespace();
			if (this.text[this.pos] === ",") {
				this.pos++;
				continue;
			}
			this.expect("}");
			return result;
		}
	}

	private parseArray(): JsonValue[] {
		const result: JsonValue[] = [];
		this.pos++; // [
		this.skipWhitespace();
		if (this.text[this.pos] === "]") {
			this.pos++;
			return result;
		}
		for (;;) {
			this.skipWhitespace();
			result.push(this.parseValue());
			this.skipWhitespace();
			if (this.text[this.pos] === ",") {
				this.pos++;
				continue;
			}
			this.expect("]");
			return result;
		}
	}

	private parseString(): string {
		this.pos++; // opening quote
		let out = "";
		let start = this.pos;
		for (;;) {
			const code = this.text.charCodeAt(this.pos);
			if (Number.isNaN(code)) this.fail("unterminated string");
			if (code === 0x22) {
				out += this.text.slice(start, this.pos);
				this.pos++;
				return out;
			}
			if (code < 0x20) this.fail("unescaped control character in string");
			if (code === 0x5c) {
				out += this.text.slice(start, this.pos);
				out += this.parseEscape();
				start = this.pos;
				continue;
			}
			this.pos++;
		}
	}

	private parseEscape(): string {
		const c = this.text[this.pos + 1];
		this.pos += 2;
		switch (c) {
			case '"':
				return '"';
			case "\\":
				return "\\";
			case "/":
				return "/";
			case "b":
				return "\b";
			case "f":
				return "\f";
			case "n":
				return "\n";
			case "r":
				return "\r";
			case "t":
				return "\t";
			case "u": {
				const hex = this.text.slice(this.pos, this.pos + 4);
				if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail("invalid \\u escape", this.pos - 2);
				this.pos += 4;
				return String.fromCharCode(parseInt(hex, 16));
			}
			default:
				return this.fail("invalid escape", this.pos - 2);
		}
	}

	private parseNumber(): number {
		NUMBER.lastIndex = this.pos;
		const match = NUMBER.exec(this.text);
		if (!match) return this.fail("invalid number");
		this.pos += match[0].length;
		return Number(match[0]);
	}

	private parseLiteral<T extends JsonValue>(word: string, value: T): T {
		if (this.text.startsWith(word, this.pos)) {
			this.pos += word.length;
			return value;
		}
		return this.fail(`unexpected character ${JSON.stringify(this.text[this.pos])}`);
	}

	private expect(c: string): void {
		if (this.text[this.pos] !== c) {
			const found = this.text[this.pos];
			this.fail(found === undefined ? `expected ${JSON.stringify(c)} before end of input` : `expected ${JSON.stringify(c)}`);
		}
		this.pos++;
	}

	private skipWhitespace(): void {
		for (;;) {
			const c = this.text[this.pos];
			if (c === " " || c === "\t" || c === "\n" || c === "\r") this.pos++;
			else return;
		}
	}

	private fail(message: string, at = this.pos): never {
		let line = 1;
		let lineStart = 0;
		for (let i = 0; i < at && i < this.text.length; i++) {
			if (this.text[i] === "\n") {
				line++;
				lineStart = i + 1;
			}
		}
		throw new JsonError(message, line, at - lineStart + 1);
	}
}
