// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

const SCRIPT = resolve("scripts/docker-start.sh");
const MIGRATE = "prisma migrate deploy";

describe("Container start script", () => {
	let root: string;

	const stub = (path: string, body: string) => {
		const file = join(root, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, `#!/bin/sh\n${body}\n`);
		chmodSync(file, 0o755);
	};

	// The Prisma CLI and `node` are replaced by scripts that only say they ran.
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "docker-start-"));
		stub("node_modules/.bin/prisma", 'echo "prisma $*"\neval "$PRISMA_STUB"');
		stub("bin/node", 'echo "node $* pid=$$"');
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	const start = (env: Record<string, string> = {}) => {
		const run = spawnSync("sh", [SCRIPT], {
			cwd: root,
			env: { PATH: `${join(root, "bin")}:${process.env.PATH}`, ...env },
			encoding: "utf8",
		});
		return {
			status: run.status,
			stderr: run.stderr,
			ran: run.stdout.trim().split("\n").filter(Boolean),
			app: `node dist/main.js pid=${run.pid}`,
		};
	};

	test.each([
		["unset", {}],
		["empty", { MIGRATE_ON_START: "" }],
		["true", { MIGRATE_ON_START: "true" }],
	])(
		"migrates and then becomes the app when MIGRATE_ON_START is %s",
		(_, env) => {
			const result = start(env);

			expect(result.ran).toEqual([MIGRATE, result.app]);
			expect(result.status).toBe(0);
		},
	);

	test("starts the app without migrating when MIGRATE_ON_START is false", () => {
		const result = start({ MIGRATE_ON_START: "false" });

		expect(result.ran).toEqual([result.app]);
		expect(result.status).toBe(0);
	});

	test.each(["False", "0", "no", "true "])(
		"stops the start and names the variable when MIGRATE_ON_START is '%s'",
		(value) => {
			const result = start({ MIGRATE_ON_START: value });

			expect(result.ran).toEqual([]);
			expect(result.status).toBe(1);
			expect(result.stderr).toContain("MIGRATE_ON_START");
		},
	);

	test("stops the start with the migration's exit code when the migration fails", () => {
		const result = start({ PRISMA_STUB: "exit 3" });

		expect(result.ran).toEqual([MIGRATE]);
		expect(result.status).toBe(3);
	});

	test("lets the migration finish and doesn't start the app when stopped during it", () => {
		const result = start({
			PRISMA_STUB: 'kill -TERM "$PPID"\necho "migration done"',
		});

		expect(result.ran).toEqual([MIGRATE, "migration done"]);
		expect(result.status).toBe(0);
	});
});
