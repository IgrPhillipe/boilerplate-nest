// The test standard (docs/testing.md) as ESLint rules, shared by the
// boilerplates. Don't edit it in one repository: see standards/README.md.

import vitest from "@vitest/eslint-plugin";

import { IMPORT_PATTERNS, IMPORT_SYNTAX } from "./eslint.base.mjs";

const FIXED_WAIT = "Wait for an outcome, never a fixed time.";

/** Words a test title never uses (docs/testing.md, section 2). */
export const DISALLOWED_TITLE_WORDS = [
	"should",
	"works",
	"correctly",
	"properly",
	"test",
];

/** Rules every test file follows, whatever its runner. */
export const commonTestRules = (files) => ({
	files,
	rules: {
		"max-lines": [
			"error",
			{ max: 200, skipBlankLines: true, skipComments: true },
		],
		"no-restricted-syntax": [
			"error",
			{
				selector:
					"CallExpression:matches([callee.name='test'], [callee.object.name='test'], [callee.callee.object.name='test']) TryStatement",
				message: "No try in a test body: assert on the outcome.",
			},
			// The base rule's selectors: this entry replaces it for test files.
			...IMPORT_SYNTAX,
		],
		"no-restricted-globals": [
			"error",
			{ name: "setTimeout", message: FIXED_WAIT },
			{ name: "setInterval", message: FIXED_WAIT },
		],
		"no-restricted-properties": [
			"error",
			...["window", "globalThis"].flatMap((object) =>
				["setTimeout", "setInterval"].map((property) => ({
					object,
					property,
					message: FIXED_WAIT,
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
				].map((name) => ({ name, message: FIXED_WAIT })),
				// The base rule's patterns: this entry replaces it for test files.
				patterns: IMPORT_PATTERNS,
			},
		],
	},
});

/** Vitest specs: `files` are the globs of the spec files. */
export const vitestRules = (files) => [
	{
		files,
		...vitest.configs.recommended,
		rules: {
			...vitest.configs.recommended.rules,
			"vitest/consistent-test-it": [
				"error",
				{ fn: "test", withinDescribe: "test" },
			],
			"vitest/valid-title": [
				"error",
				{ disallowedWords: DISALLOWED_TITLE_WORDS },
			],
			"vitest/prefer-lowercase-title": ["error", { ignore: ["describe"] }],
			"vitest/no-focused-tests": "error",
			"vitest/no-disabled-tests": "error",
			"vitest/expect-expect": "error",
			"vitest/no-conditional-in-test": "error",
			"vitest/no-conditional-tests": "error",
			"vitest/no-conditional-expect": "error",
		},
	},
	commonTestRules(files),
];
