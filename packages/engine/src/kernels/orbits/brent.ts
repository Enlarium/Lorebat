// Brent's method: the numeric fallback for pin sets with no closed form
// (docs/design/astronomy.md#solving-groups). Pure.

/**
 * A root of `f` between `lo` and `hi`, where f(lo) and f(hi) differ in sign; null when they
 * don't or `f` isn't finite there. Converges to a relative tolerance of about 1e-13.
 */
export function brent(f: (x: number) => number, lo: number, hi: number, maxIter = 200): number | null {
	let a = lo, b = hi;
	let fa = f(a), fb = f(b);
	if (!Number.isFinite(fa) || !Number.isFinite(fb)) return null;
	if (fa === 0) return a;
	if (fb === 0) return b;
	if (fa * fb > 0) return null;
	let c = a, fc = fa, d = b - a, e = d;
	for (let i = 0; i < maxIter; i++) {
		if (fb * fc > 0) {
			c = a;
			fc = fa;
			d = e = b - a;
		}
		if (Math.abs(fc) < Math.abs(fb)) {
			a = b;
			b = c;
			c = a;
			fa = fb;
			fb = fc;
			fc = fa;
		}
		const tol = 2e-16 * Math.abs(b) + 1e-13 * Math.abs(b) + Number.MIN_VALUE;
		const m = (c - b) / 2;
		if (Math.abs(m) <= tol || fb === 0) return b;
		if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
			// Inverse quadratic interpolation, or the secant when two points coincide.
			const s = fb / fa;
			let p: number, q: number;
			if (a === c) {
				p = 2 * m * s;
				q = 1 - s;
			} else {
				const qq = fa / fc, r = fb / fc;
				p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1));
				q = (qq - 1) * (r - 1) * (s - 1);
			}
			if (p > 0) q = -q;
			else p = -p;
			if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) {
				e = d;
				d = p / q;
			} else {
				d = m;
				e = d;
			}
		} else {
			d = m;
			e = d;
		}
		a = b;
		fa = fb;
		b += Math.abs(d) > tol ? d : m > 0 ? tol : -tol;
		fb = f(b);
		if (!Number.isFinite(fb)) return null;
	}
	return b;
}

/**
 * A positive root of `f` over [lo, hi], searched in log space (the fits span many orders of
 * magnitude): the interval is scanned for a sign change, then refined by Brent's method. Null when
 * there is none.
 */
export function solvePositive(f: (x: number) => number, lo: number, hi: number, steps = 64): number | null {
	const g = (u: number) => f(Math.exp(u));
	const a = Math.log(lo), b = Math.log(hi);
	let u0 = a;
	let f0 = g(u0);
	for (let i = 1; i <= steps; i++) {
		const u1 = a + ((b - a) * i) / steps;
		const f1 = g(u1);
		if (Number.isFinite(f0) && Number.isFinite(f1) && (f0 === 0 || f0 * f1 <= 0)) {
			const r = brent(g, u0, u1);
			if (r !== null) return Math.exp(r);
		}
		u0 = u1;
		f0 = f1;
	}
	return null;
}
