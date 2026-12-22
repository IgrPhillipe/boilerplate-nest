import { execFile, execFileSync } from "node:child_process";

import { ConfigService } from "@nestjs/config";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	onTestFinished,
	test,
} from "vitest";

import { type Env, EXAMPLE_ADMIN_PASSWORD } from "@/config";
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

	test("finds the admin whatever the case and outer spaces of ADMIN_EMAIL", async () => {
		const env = { NODE_ENV: "test", ADMIN_PASSWORD: "a-real-password" };

		const first = await seed({ ...env, ADMIN_EMAIL: "  Owner@Example.com " });
		const second = await seed({ ...env, ADMIN_EMAIL: "OWNER@example.com" });

		expect([first.code, second.code]).toEqual([0, 0]);
		expect(first.output + second.output).not.toMatch(/owner@example\.com/i);
		const rows = await t.prisma.user.findMany();
		expect(rows.map(({ email }) => email)).toEqual([EMAIL]);
	});

	test("doesn't print the email of an admin that already exists", async () => {
		const env = { NODE_ENV: "test", ADMIN_PASSWORD: EXAMPLE_ADMIN_PASSWORD };
		await seed(env);

		const result = await seed(env);

		expect(result.code).toBe(0);
		expect(result.output).not.toContain(EMAIL);
		expect(await t.prisma.user.count()).toBe(1);
	});

	test("redacts the email a database error quotes", async () => {
		// A rule of the database can quote the row it refuses.
		await t.prisma.$executeRawUnsafe(`
			CREATE FUNCTION refuse_user() RETURNS trigger LANGUAGE plpgsql
			AS $$ BEGIN RAISE EXCEPTION 'refused %', NEW.email; END $$`);
		await t.prisma.$executeRawUnsafe(`
			CREATE TRIGGER refuse_user BEFORE INSERT ON "User"
			FOR EACH ROW EXECUTE FUNCTION refuse_user()`);

		onTestFinished(async () => {
			await t.prisma.$executeRawUnsafe("DROP FUNCTION refuse_user CASCADE");
		});

		const result = await seed({
			NODE_ENV: "test",
			ADMIN_PASSWORD: "a-real-password",
		});

		expect(result.code).toBe(1);
		expect(result.output).toContain("refused [ADMIN_EMAIL]");
		expect(result.output).not.toContain(EMAIL);
	});

	// DATABASE_URL alone, without the DB_* variables, down to its `?schema=`.
	test("seeds the schema of DATABASE_URL that the Prisma CLI migrated", async () => {
		const config = t.app.get<ConfigService<Env, true>>(ConfigService);
		const url = new URL(config.get("DATABASE_URL", { infer: true }));
		url.searchParams.set("schema", "seed_schema");
		const env = { DATABASE_URL: url.toString(), DB_HOST: "", DB_NAME: "" };
		await t.prisma.$executeRaw`DROP SCHEMA IF EXISTS seed_schema CASCADE`;
		execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
			env: { ...process.env, ...env },
			stdio: "ignore",
		});

		const result = await seed({ ...env, ADMIN_PASSWORD: "a-real-password" });

		expect(result.code).toBe(0);
		const rows = await t.prisma.$queryRaw<{ email: string }[]>`
			SELECT email FROM seed_schema."User"`;
		expect(rows).toEqual([{ email: EMAIL }]);
		expect(await t.prisma.user.count()).toBe(0);
		await t.prisma.$executeRaw`DROP SCHEMA seed_schema CASCADE`;
	});
});
