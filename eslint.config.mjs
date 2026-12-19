// @ts-check

import eslint from "@eslint/js";
import eslintComments from "@eslint-community/eslint-plugin-eslint-comments";
import vitest from "@vitest/eslint-plugin";
import unusedImports from "eslint-plugin-unused-imports";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
	{
		ignores: [
			"eslint.config.mjs",
			"dist/**",
			"coverage/**",
			".claude/**",
			".cursor/**",
			".agents/**",
			"src/infra/prisma/generated/**",
		],
	},
	eslint.configs.recommended,
	...tseslint.configs.recommendedTypeChecked,
	{
		languageOptions: {
			globals: {
				...globals.node,
			},
			sourceType: "commonjs",
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
	},
	{
		plugins: { "unused-imports": unusedImports },
		rules: {
			"unused-imports/no-unused-imports": "error",
			"@typescript-eslint/no-unused-vars": [
				"error",
				{ argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
			],
			"func-style": ["error", "expression", { allowArrowFunctions: true }],
		},
	},
	{
		// A disable comment says why: `// eslint-disable-next-line <rule> -- <reason>`.
		plugins: { "@eslint-community/eslint-comments": eslintComments },
		rules: {
			"@eslint-community/eslint-comments/require-description": "error",
		},
	},
	{
		// The test standard, docs/testing.md.
		files: ["src/**/*.spec.ts", "src/tests/**/*.ts"],
		plugins: { vitest },
		rules: {
			"vitest/valid-title": [
				"error",
				{
					disallowedWords: ["should", "works", "correctly", "properly", "test"],
					mustMatch: {
						test: [
							"^[^A-Z]",
							"Start the title lowercase: <result> when <condition>",
						],
					},
				},
			],
			"vitest/consistent-test-it": [
				"error",
				{ fn: "test", withinDescribe: "test" },
			],
			"vitest/no-focused-tests": "error",
			// A skipped test needs a reason, in the disable comment.
			"vitest/no-disabled-tests": "error",
			"vitest/expect-expect": "error",
			"vitest/no-conditional-in-test": "error",
			"no-restricted-syntax": [
				"error",
				{
					selector:
						"CallExpression:matches([callee.name='test'], [callee.object.name='test'], [callee.callee.object.name='test']) TryStatement",
					message: "No try in a test body: assert on the outcome.",
				},
			],
			"no-restricted-globals": [
				"error",
				{
					name: "setTimeout",
					message: "Wait for an outcome, never a fixed time.",
				},
				{
					name: "setInterval",
					message: "Wait for an outcome, never a fixed time.",
				},
			],
			"no-restricted-properties": [
				"error",
				...["window", "globalThis"].flatMap((object) =>
					["setTimeout", "setInterval"].map((property) => ({
						object,
						property,
						message: "Wait for an outcome, never a fixed time.",
					})),
				),
			],
			"no-restricted-imports": [
				"error",
				{
					paths: [
						"timers",
						"node:timers",
						"timers/promises",
						"node:timers/promises",
					].map((name) => ({
						name,
						message: "Wait for an outcome, never a fixed time.",
					})),
				},
			],
		},
	},
	{
		// Supertest response bodies are typed as any.
		files: ["src/tests/**/*.ts"],
		rules: {
			"@typescript-eslint/no-unsafe-argument": "off",
			"@typescript-eslint/no-unsafe-assignment": "off",
			"@typescript-eslint/no-unsafe-member-access": "off",
		},
	},
);
