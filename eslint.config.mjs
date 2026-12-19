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
);
