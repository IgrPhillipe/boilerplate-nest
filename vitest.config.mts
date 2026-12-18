import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// The contract tests use their own database next to the dev one, so they can wipe it.
const fromFile = config({ quiet: true }).parsed ?? {};
const baseName = process.env.DB_NAME ?? fromFile.DB_NAME ?? "nestjs";

// The test standard is docs/testing.md.
export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		globals: true,
		environment: "node",
		setupFiles: ["src/tests/setup.ts"],
		// A flaky test is a bug: fix it or delete it.
		retry: 0,
		projects: [
			{
				extends: true,
				test: {
					name: "unit",
					include: ["src/**/*.spec.ts"],
				},
			},
			{
				extends: true,
				test: {
					name: "e2e",
					include: ["src/tests/e2e/**/*.e2e.ts"],
					globalSetup: ["src/tests/e2e/global-setup.ts"],
					env: {
						NODE_ENV: "test",
						DB_NAME: baseName.endsWith("_e2e") ? baseName : `${baseName}_e2e`,
						// Fixed so token expiry tests don't depend on the local .env.
						JWT_ACCESS_EXPIRES_IN: "15m",
						// High enough for the suites; auth.e2e.ts lowers it for its rate-limit tests.
						LOGIN_RATE_LIMIT: "1000",
					},
					// The files share one test database.
					fileParallelism: false,
					testTimeout: 20_000,
					hookTimeout: 30_000,
				},
			},
		],
	},
});
