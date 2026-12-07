// UTF-8 decoding with the format's encoding rules (docs/format/specification.md#encoding):
// valid UTF-8 only, and no byte-order mark.

export type DecodeResult = { ok: true; text: string } | { ok: false; message: string };

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function decodeUtf8(bytes: Uint8Array): DecodeResult {
	if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
		return { ok: false, message: "starts with a UTF-8 byte-order mark" };
	}
	try {
		return { ok: true, text: decoder.decode(bytes) };
	} catch {
		return { ok: false, message: "is not valid UTF-8" };
	}
}

const encoder = new TextEncoder();

export function encodeUtf8(text: string): Uint8Array {
	return encoder.encode(text);
}
