import { execFileSync } from "node:child_process";

import type { TestProject } from "vitest/node";

/** Creates the test database if needed and applies the migrations. */
export default function setup(project: TestProject) {
	execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
		env: { ...process.env, ...project.config.env },
		stdio: "inherit",
	});
}
