// Blackbody colours: docs/astronomy/physics/stars.md.
//
// Planck's law integrated against the CIE 1931 colour-matching functions gives XYZ, which converts
// to linear sRGB, is normalized so its largest channel is 1, then gamma-encoded. The matching
// functions are the multi-lobe Gaussian fit of Wyman, Sloan & Shirley (2013). A table every 100 K
// is built on first use; colours between entries are interpolated.

const H = 6.62607015e-34;
const C = 299_792_458;
const K = 1.380649e-23;

const lobe = (l: number, mu: number, s1: number, s2: number) => {
	const t = (l - mu) / (l < mu ? s1 : s2);
	return Math.exp(-0.5 * t * t);
};

/** CIE 1931 2° colour-matching functions at a wavelength in nm. */
function cmf(l: number): [number, number, number] {
	return [
		1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2),
		0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1),
		1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8),
	];
}

/** Planck's law, spectral radiance per unit wavelength, at λ in m. */
export function planck(lambda: number, T: number): number {
	return (2 * H * C * C) / lambda ** 5 / Math.expm1((H * C) / (lambda * K * T));
}

const gamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** The sRGB colour of a blackbody at T K, each channel 0 to 1. */
export function blackbodyRgb(T: number): [number, number, number] {
	let X = 0, Y = 0, Z = 0;
	for (let l = 380; l <= 780; l += 5) {
		const p = planck(l * 1e-9, T);
		const [x, y, z] = cmf(l);
		X += p * x;
		Y += p * y;
		Z += p * z;
	}
	const lin = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z].map((c) => Math.max(0, c));
	const max = Math.max(...lin);
	return lin.map((c) => gamma(max > 0 ? c / max : 0)) as [number, number, number];
}

const T_MIN = 500;
const T_MAX = 40_000;
const STEP = 100;
let table: [number, number, number][] | null = null;

/** A blackbody's colour as #rrggbb, from the table (500 to 40,000 K, clamped). */
export function blackbodyColor(T: number | null): string | null {
	if (typeof T !== "number" || !Number.isFinite(T) || !(T > 0)) return null;
	table ??= Array.from({ length: (T_MAX - T_MIN) / STEP + 1 }, (_, i) => blackbodyRgb(T_MIN + i * STEP));
	const x = (Math.max(T_MIN, Math.min(T_MAX, T)) - T_MIN) / STEP;
	const i = Math.min(table.length - 2, Math.floor(x));
	const f = x - i;
	const a = table[i]!, b = table[i + 1]!;
	const hex = (c: number) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, "0");
	return `#${hex(a[0] + (b[0] - a[0]) * f)}${hex(a[1] + (b[1] - a[1]) * f)}${hex(a[2] + (b[2] - a[2]) * f)}`;
}
