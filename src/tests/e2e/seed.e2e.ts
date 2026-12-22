import { execFile } from "node:child_process";

import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "vitest";

import { EXAMPLE_ADMIN_PASSWORD } from "@/config";
import { createTestApp, login, reset, type TestApp } from "@/tests/e2e/app";

const EMAIL = "owner@example.com";

let t: TestApp;

beforeAll(async () => {
	t = await createTestApp();
});

beforeEach(async () => {
	await reset(t);
});

afterAll(async () => {
	await t.close();
});

/** Runs the script as `pnpm db:seed` does, against the test database. */
const seed = (env: Record<string, string>) =>
	new Promise<{ code: number; output: string }>((done) => {
		execFile(
			"pnpm",
			["exec", "tsx", "src/infra/prisma/seed.ts"],
			{ env: { ...process.env, ADMIN_EMAIL: EMAIL, ...env } },
			(error, stdout, stderr) => {
				done({
					code: error ? Number(error.code) : 0,
					output: `${stdout}${stderr}`,
				});
			},
		);
	});

describe("pnpm db:seed", () => {
	// Empty counts as unset, and keeps a local .env from filling it in.
	test.each(["production", ""])(
		"refuses the .env.example password when NODE_ENV is %j",
		async (NODE_ENV) => {
			const result = await seed({
				NODE_ENV,
				ADMIN_PASSWORD: EXAMPLE_ADMIN_PASSWORD,
			});

			expect(result.code).toBe(1);
			expect(result.output).toContain("ADMIN_PASSWORD is the one in");
			expect(result.output).not.toContain(EMAIL);
			expect(await t.prisma.user.count()).toBe(0);
		},
	);

	test("creates the admin in production without printing the email", async () => {
		const password = "a-password-of-my-own";

		const result = await seed({
			NODE_ENV: "production",
			ADMIN_PASSWORD: password,
		});

		expect(result.code).toBe(0);
		expect(result.output).not.toContain(EMAIL);
		await login(t, EMAIL, password);
	});

	test("doesn't print the email of an admin that already exists", async () => {
		const env = { NODE_ENV: "test", ADMIN_PASSWORD: EXAMPLE_ADMIN_PASSWORD };
		await seed(env);

		const result = await seed(env);

		expect(result.code).toBe(0);
		expect(result.output).not.toContain(EMAIL);
		expect(await t.prisma.user.count()).toBe(1);
	});
});
