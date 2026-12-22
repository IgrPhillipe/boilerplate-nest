import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// The contract tests use their own database next to the dev one, so they can wipe it.
const fromFile = config({ quiet: true }).parsed ?? {};
const baseName = process.env.DB_NAME ?? fromFile.DB_NAME ?? "nestjs";

/** Lines and branches, checked file by file (docs/testing.md, section 7). */
const FLOOR = { lines: 90, branches: 90, perFile: true };

// The test standard is docs/testing.md.
export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		environment: "node",
		setupFiles: ["src/tests/setup.ts"],
		// A flaky test is a bug: fix it or delete it.
		retry: 0,
		coverage: {
			provider: "v8",
			include: ["src/**/*.ts"],
			exclude: [
				"src/**/*.spec.ts",
				"src/tests/**",
				"src/infra/prisma/generated/**",
				"src/infra/prisma/seed.ts",
				"src/main.ts",
			],
			// Leaves out the branch the compiler adds to decorator metadata,
			// `typeof T === "undefined" ? Object : T`, whose first side never runs.
			ignoreNode: (node, type) =>
				type === "branch" &&
				node.type === "ConditionalExpression" &&
				node.test.type === "BinaryExpression" &&
				node.test.left.type === "UnaryExpression" &&
				node.test.left.operator === "typeof" &&
				node.consequent.type === "Identifier" &&
				node.consequent.name === "Object",
			// Coverage by risk: only the sensitive modules have a floor, and each
			// file must meet it on its own. `pnpm test:coverage` runs both projects.
			thresholds: {
				"src/common/errors/**": FLOOR,
				"src/common/filters/**": FLOOR,
				"src/common/pipes/**": FLOOR,
				"src/common/utils/**": FLOOR,
				"src/modules/auth/**": FLOOR,
				"src/modules/users/users.service.ts": FLOOR,
			},
		},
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
					include: ["src/tests/e2e/*.e2e.ts"],
					globalSetup: ["src/tests/e2e/global-setup.ts"],
					env: {
						NODE_ENV: "test",
						DB_NAME: baseName.endsWith("_e2e") ? baseName : `${baseName}_e2e`,
						// The tests wipe their database, so they never follow a
						// DATABASE_URL: only the DB_* variables, with the name above.
						DATABASE_URL: "",
						DB_SSL_MODE: "",
						DB_SSL_CA: "",
						// Fixed so token expiry tests don't depend on the local .env.
						JWT_ACCESS_EXPIRES_IN: "15m",
						// High enough for the suites; login-limit.e2e.ts lowers it.
						LOGIN_FAILURE_LIMIT_PER_IP: "1000",
						TRUST_PROXY_HOPS: "0",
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
