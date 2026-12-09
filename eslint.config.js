// Enforces the import rules of docs/design/engine-boundary.md#module-layout.
// TypeScript project references give each package its own build, and each
// package's `rootDir: "src"` makes tsc reject a relative import that leaves it.
// This file covers the rest: which package may import which.
import tseslint from "typescript-eslint";

/** Allowed @lorebat/* imports per package. Every other @lorebat/* import is an error. */
const allowed = {
	protocol: [],
	engine: ["protocol"],
	client: ["protocol"],
	"storage-fsa": ["protocol"],
	ui: ["client", "protocol", "storage-fsa"],
};

/** Pure leaf modules a package may import from a package it otherwise may not. */
const leaves = {
	ui: ["@lorebat/engine/links", "@lorebat/engine/calendar", "@lorebat/engine/orbits"],
};

const packages = Object.keys(allowed);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** Matches `@lorebat/<p>` and its subpaths for every forbidden `p`, except the allowed leaves. */
function forbidden(name) {
	const banned = packages.filter((p) => p !== name && !allowed[name].includes(p));
	const except = (leaves[name] ?? []).map((l) => `(?!${escape(l)}$)`).join("");
	return `^${except}@lorebat/(${banned.map(escape).join("|")})(/.*)?$`;
}

export default tseslint.config(
	{ ignores: ["**/dist/**", "**/.tsbuild/**", "**/node_modules/**", "**/*.gen.ts", "packages/ui/vite.config.ts"] },
	...tseslint.configs.recommended,
	...packages.map((name) => ({
		files: [`packages/${name}/**/*.ts`],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							regex: forbidden(name),
							message: `@lorebat/${name} may import only: ${[...allowed[name].map((p) => `@lorebat/${p}`), ...(leaves[name] ?? [])].join(", ") || "nothing from @lorebat"}.`,
						},
					],
				},
			],
		},
	})),
	{
		// Kernels are pure leaf modules (docs/design/engine-boundary.md#engine-internals): the UI
		// bundles some of them, so they may import nothing outside kernels/.
		files: ["packages/engine/src/kernels/**/*.ts"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{ regex: "^@lorebat/", message: "Kernels import nothing from @lorebat." },
						{ regex: "^\\.\\./\\.\\./", message: "Kernels import nothing outside kernels/." },
					],
				},
			],
		},
	},
);
