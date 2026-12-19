// The lint rules every boilerplate shares, whatever its framework. Each
// repository's eslint config spreads these and adds only its framework's rules.
// Don't edit it in one repository: see standards/README.md.

import eslintComments from "@eslint-community/eslint-plugin-eslint-comments";
import unusedImports from "eslint-plugin-unused-imports";
import tseslint from "typescript-eslint";

export const TS_FILES = ["**/*.{ts,tsx,mts,cts}"];

/** Agent and editor tooling, and the shared configs (Biome formats those). */
export const SHARED_IGNORES = [
	".claude/**",
	".cursor/**",
	".agents/**",
	"standards/**",
	"commitlint.config.mjs",
];

/**
 * Imports go through `@/*` (docs/standards.md, "Imports"): `./` stays for a
 * barrel and a neighbour, `../` and a per-folder alias are errors. Spread it
 * into any `no-restricted-imports` of your own: the last one wins in flat config.
 */
export const IMPORT_PATTERNS = [
	{
		regex: "^\\.\\.(/|$)",
		message:
			"Import through the @/ alias, not ../ (docs/standards.md, Imports).",
	},
	{
		regex:
			"^@(common|infra|modules|config|tests|lib|features|components|services|server|providers|styles|assets|routes|hooks)(/|$)",
		message:
			"The only alias is @/*: write @/<folder>/... (docs/standards.md, Imports).",
	},
];

/**
 * Type-checked TypeScript, no unused code, arrow functions, and a reason on
 * every disable comment. `tsconfigRootDir` is the repository root
 * (`import.meta.dirname` in its eslint config).
 */
export const baseRules = ({ tsconfigRootDir }) => [
	{ ignores: SHARED_IGNORES },
	...tseslint.configs.recommendedTypeChecked.map((config) => ({
		...config,
		files: TS_FILES,
	})),
	{
		files: TS_FILES,
		languageOptions: {
			parserOptions: { projectService: true, tsconfigRootDir },
		},
		plugins: {
			"unused-imports": unusedImports,
			"@eslint-community/eslint-comments": eslintComments,
		},
		rules: {
			"@typescript-eslint/no-unused-vars": [
				"error",
				{ argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
			],
			"unused-imports/no-unused-imports": "error",
			"no-restricted-imports": ["error", { patterns: IMPORT_PATTERNS }],
			"func-style": ["error", "expression", { allowArrowFunctions: true }],
			// A disable comment says why: `// eslint-disable-next-line <rule> -- <reason>`.
			"@eslint-community/eslint-comments/require-description": "error",
		},
	},
];
