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
			"func-style": ["error", "expression", { allowArrowFunctions: true }],
			// A disable comment says why: `// eslint-disable-next-line <rule> -- <reason>`.
			"@eslint-community/eslint-comments/require-description": "error",
		},
	},
];
