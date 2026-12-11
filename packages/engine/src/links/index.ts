// Entity links in article bodies: docs/format/article-bodies.md#entity-links.
//
//   [[<uuid>]]
//   [[<uuid>|<label>]]
//   [[<uuid>#<field>]]    a live value of the entity
//
// A pure leaf module: the engine uses it to index links, and the UI imports it so the
// rendered page and the index agree on one grammar (docs/wiki/search.md#indexes).
// It holds no state and imports nothing.

export interface EntityLink {
	uuid: string;
	/** The label, or null when the link has none. */
	label: string | null;
	/** For a live value, the field shown in place of a link, such as `day`; else null. */
	field: string | null;
	/** Offset of the first `[`. */
	start: number;
	/** Offset just after the closing `]]`. */
	end: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UUID_LENGTH = 36;
const FIELD = /^[A-Za-z]+(\.[1-9][0-9]{0,3})?$/;

/**
 * Matches an entity link starting exactly at `pos`, ignoring context (code spans and the
 * like are the caller's business). Returns null when the text there is not a link.
 */
export function matchLinkAt(text: string, pos: number): EntityLink | null {
	if (text.charCodeAt(pos) !== 0x5b || text.charCodeAt(pos + 1) !== 0x5b) return null;
	const idStart = pos + 2;
	const uuid = text.slice(idStart, idStart + UUID_LENGTH);
	if (!UUID.test(uuid)) return null;
	const after = idStart + UUID_LENGTH;
	if (text.startsWith("]]", after)) return { uuid, label: null, field: null, start: pos, end: after + 2 };
	if (text.charCodeAt(after) === 0x23) {
		// #
		const close = text.indexOf("]]", after + 1);
		const field = close < 0 ? "" : text.slice(after + 1, close);
		return FIELD.test(field) ? { uuid, label: null, field, start: pos, end: close + 2 } : null;
	}
	if (text.charCodeAt(after) !== 0x7c) return null; // |
	const close = text.indexOf("]]", after + 1);
	if (close < 0) return null;
	const label = text.slice(after + 1, close);
	if (label.length === 0 || /[\r\n]/.test(label)) return null;
	return { uuid, label, field: null, start: pos, end: close + 2 };
}

/**
 * Every entity link in a body, in order. Skips fenced and indented code blocks, code spans,
 * autolinks and `\[[`, where `[[` is literal text.
 */
export function extractLinks(body: string): EntityLink[] {
	const out: EntityLink[] = [];
	for (const range of proseRanges(body)) scanInline(body, range.start, range.end, out);
	return out;
}

/** The uuids a body links to, without duplicates. */
export function linkedUuids(body: string): Set<string> {
	return new Set(extractLinks(body).map((l) => l.uuid));
}

/**
 * Replaces every entity link with `replace(link)`, leaving all other text as is.
 * Used for search text (links match as display names) and for the editor's folded view.
 */
export function replaceLinks(body: string, replace: (link: EntityLink) => string): string {
	let out = "";
	let last = 0;
	for (const link of extractLinks(body)) {
		out += body.slice(last, link.start) + replace(link);
		last = link.end;
	}
	return out + body.slice(last);
}

/** A live value's reference, as the protocol names it: `<uuid>#<field>`. */
export function valueRef(uuid: string, field: string): string {
	return `${uuid}#${field}`;
}

/** The references of a body's live values, without duplicates. */
export function valueRefs(body: string): string[] {
	return [...new Set(extractLinks(body).flatMap((l) => (l.field === null ? [] : [valueRef(l.uuid, l.field)])))];
}

/** Writes a live value in its stored form. */
export function formatValue(uuid: string, field: string): string {
	return `[[${valueRef(uuid, field)}]]`;
}

/** Writes a link in its stored form. */
export function formatLink(uuid: string, label?: string | null): string {
	return label ? `[[${uuid}|${label}]]` : `[[${uuid}]]`;
}

// ---------------------------------------------------------------------------
// Blocks: find the text outside code blocks.

interface Range {
	start: number;
	end: number;
}

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;

function proseRanges(text: string): Range[] {
	const ranges: Range[] = [];
	let proseStart = 0;
	let pos = 0;
	let fence: { char: string; length: number } | null = null;
	let previousBlank = true;
	let inIndented = false;
	/** Ends the current prose range at `at`; the next one starts after the code. */
	const cut = (at: number) => {
		if (at > proseStart) ranges.push({ start: proseStart, end: at });
	};
	while (pos < text.length) {
		const nl = text.indexOf("\n", pos);
		const lineEnd = nl < 0 ? text.length : nl;
		const next = nl < 0 ? text.length : nl + 1;
		const line = text.slice(pos, lineEnd).replace(/\r$/, "");
		const blank = line.trim() === "";
		if (fence) {
			const close = new RegExp(`^ {0,3}${fence.char === "`" ? "`" : "~"}{${fence.length},}\\s*$`);
			if (close.test(line)) {
				fence = null;
				proseStart = next;
			}
		} else {
			const open = FENCE_OPEN.exec(line);
			// A backtick fence's info string can't contain a backtick.
			if (open && !(open[1]![0] === "`" && open[2]!.includes("`"))) {
				fence = { char: open[1]![0]!, length: open[1]!.length };
				cut(pos);
				proseStart = text.length;
				inIndented = false;
			} else if (!blank && /^( {4}|\t)/.test(line) && (previousBlank || inIndented)) {
				// An indented code line: it can't interrupt a paragraph.
				if (!inIndented) cut(pos);
				inIndented = true;
				proseStart = next;
			} else if (!blank) {
				inIndented = false;
			}
		}
		previousBlank = blank;
		pos = next;
	}
	if (proseStart < text.length) ranges.push({ start: proseStart, end: text.length });
	return ranges.filter((r) => r.end > r.start);
}

// ---------------------------------------------------------------------------
// Inlines: links, skipping code spans, autolinks and escapes.

const AUTOLINK = /<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>/y;

function scanInline(text: string, start: number, end: number, out: EntityLink[]): void {
	let pos = start;
	while (pos < end) {
		const c = text.charCodeAt(pos);
		if (c === 0x5c) {
			// Backslash: escapes the next character.
			pos += 2;
			continue;
		}
		if (c === 0x60) {
			pos = skipCodeSpan(text, pos, end);
			continue;
		}
		if (c === 0x3c) {
			AUTOLINK.lastIndex = pos;
			const m = AUTOLINK.exec(text);
			if (m && pos + m[0].length <= end) {
				pos += m[0].length;
				continue;
			}
		}
		if (c === 0x5b) {
			const link = matchLinkAt(text, pos);
			if (link && link.end <= end) {
				out.push(link);
				pos = link.end;
				continue;
			}
		}
		pos++;
	}
}

/** From a backtick at `pos`: past the code span if it closes, else past the opening run. */
function skipCodeSpan(text: string, pos: number, end: number): number {
	let run = 0;
	while (pos + run < end && text.charCodeAt(pos + run) === 0x60) run++;
	let search = pos + run;
	while (search < end) {
		const found = text.indexOf("`", search);
		if (found < 0 || found >= end) break;
		let closeRun = 0;
		while (found + closeRun < end && text.charCodeAt(found + closeRun) === 0x60) closeRun++;
		if (closeRun === run) return found + closeRun;
		search = found + closeRun;
	}
	return pos + run;
}
