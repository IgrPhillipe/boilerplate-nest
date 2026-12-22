// @ts-check

import eslint from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

import { baseRules } from "./standards/eslint.base.mjs";
import { vitestRules } from "./standards/eslint.tests.mjs";

export default tseslint.config(
	{
		ignores: [
			"eslint.config.mjs",
			"dist/**",
			"coverage/**",
			"src/infra/prisma/generated/**",
		],
	},
	eslint.configs.recommended,
	...baseRules({ tsconfigRootDir: import.meta.dirname }),
	{
		languageOptions: {
			globals: { ...globals.node },
			sourceType: "commonjs",
		},
	},
	...vitestRules(["src/**/*.spec.ts", "src/tests/**/*.ts"]),
	{
		// Supertest response bodies are typed as any.
		files: ["src/tests/**/*.ts"],
		rules: {
			"@typescript-eslint/no-unsafe-argument": "off",
			"@typescript-eslint/no-unsafe-assignment": "off",
			"@typescript-eslint/no-unsafe-member-access": "off",
		},
	},
	{
		// Over the limit of docs/testing.md before it existed. This list only
		// shrinks: take a file out when it is rewritten, and never add one.
		files: [
			"src/common/errors/field-issues.spec.ts",
			"src/common/filters/all-exceptions.filter.spec.ts",
			"src/config/config.spec.ts",
			"src/modules/users/users.service.spec.ts",
			"src/tests/e2e/auth.e2e.ts",
			"src/tests/e2e/login-limit.e2e.ts",
			"src/tests/e2e/user-credentials.e2e.ts",
			"src/tests/e2e/users.e2e.ts",
		],
		rules: { "max-lines": "off" },
	},
);
