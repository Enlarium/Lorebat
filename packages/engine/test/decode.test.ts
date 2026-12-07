import { describe, expect, it } from "vitest";
import { decodeUtf8 } from "../src/io/decode.js";

describe("decodeUtf8", () => {
	it("decodes UTF-8", () => {
		expect(decodeUtf8(new TextEncoder().encode("Ünïcode ✓"))).toEqual({ ok: true, text: "Ünïcode ✓" });
	});

	it("rejects a byte-order mark", () => {
		expect(decodeUtf8(new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d]))).toMatchObject({ ok: false, message: /byte-order mark/ });
	});

	it("rejects invalid UTF-8", () => {
		expect(decodeUtf8(new Uint8Array([0x7b, 0xc3, 0x28, 0x7d]))).toMatchObject({ ok: false, message: /not valid UTF-8/ });
	});

	it("rejects an encoded lone surrogate", () => {
		expect(decodeUtf8(new Uint8Array([0xed, 0xa0, 0x80]))).toMatchObject({ ok: false });
	});
});
