import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// The e2e tests use their own database next to the dev one, so they can wipe it.
const fromFile = config({ quiet: true }).parsed ?? {};
const baseName = process.env.DB_NAME ?? fromFile.DB_NAME ?? "nestjs";

export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		globals: true,
		environment: "node",
		include: ["test/**/*.e2e-spec.ts"],
		setupFiles: ["src/test-setup.ts"],
		globalSetup: ["test/support/global-setup.ts"],
		env: {
			NODE_ENV: "test",
			DB_NAME: baseName.endsWith("_e2e") ? baseName : `${baseName}_e2e`,
			// High enough for the suites; rate-limit.e2e-spec.ts lowers it on its own.
			LOGIN_RATE_LIMIT: "1000",
		},
		// The specs share one database.
		fileParallelism: false,
		testTimeout: 20_000,
		hookTimeout: 30_000,
	},
});
