// Enforces the import rules of docs/design/engine-boundary.md#module-layout.
// TypeScript project references give each package its own build, and each
// package's `rootDir: "src"` makes tsc reject a relative import that leaves it.
// This file covers the rest: which package may import which.
import tseslint from "typescript-eslint";

/** Allowed @wedit/* imports per package. Every other @wedit/* import is an error. */
const allowed = {
	protocol: [],
	engine: ["protocol"],
	client: ["protocol"],
	"storage-fsa": ["protocol"],
	ui: ["client", "protocol"],
};

const packages = Object.keys(allowed);

export default tseslint.config(
	{ ignores: ["**/dist/**", "**/node_modules/**", "**/*.gen.ts"] },
	...tseslint.configs.recommended,
	...packages.map((name) => ({
		files: [`packages/${name}/**/*.ts`],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: packages
								.filter((p) => p !== name && !allowed[name].includes(p))
								.map((p) => `@wedit/${p}`),
							message: `@wedit/${name} may import only: ${allowed[name].map((p) => `@wedit/${p}`).join(", ") || "nothing from @wedit"}.`,
						},
					],
				},
			],
		},
	})),
);
