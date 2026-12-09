// Exact integer helpers. Floored division and modulo throughout (docs/format/calendars.md#overview).

export function floorDiv(a: bigint, b: bigint): bigint {
	const q = a / b;
	return (a % b !== 0n && (a < 0n) !== (b < 0n)) ? q - 1n : q;
}

export function ceilDiv(a: bigint, b: bigint): bigint {
	return -floorDiv(-a, b);
}

/** Floored modulo on numbers: the result has the sign of the divisor. */
export function mod(a: number, b: number): number {
	const r = a % b;
	if (r === 0) return 0; // not -0
	return (r < 0) !== (b < 0) ? r + b : r;
}

/** How many years y in [a, b) have (y − offset) mod every = 0. Negative when b < a. */
export function countMatches(every: number, offset: number, a: number, b: number): number {
	if (b < a) return -countMatches(every, offset, b, a);
	return Math.floor((b - 1 - offset) / every) - Math.floor((a - 1 - offset) / every);
}
