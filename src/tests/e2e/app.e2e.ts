import { ServiceUnavailableException } from "@nestjs/common";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "vitest";

import { AppService } from "@/app.service";
import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

import {
	createLimitedTestApp,
	createTestApp,
	reset,
	type TestApp,
} from "./app";

const EMAIL = "user@example.com";

describe("App helpers", () => {
	describe("createTestApp", () => {
		let t: TestApp;

		beforeAll(async () => {
			t = await createTestApp({
				override: [
					{
						provide: AppService,
						useValue: {
							getHealth: () => {
								throw new ServiceUnavailableException();
							},
						},
					},
				],
			});
		});
		afterAll(() => t.close());

		test("answers with the replacement when a provider is overridden", async () => {
			const response = await t.api().get("/health");

			expect(response.status).toBe(503);
		});
	});

	describe("reset", () => {
		let t: TestApp;

		beforeAll(async () => {
			t = await createLimitedTestApp(1);
		});
		// Not `reset`, which is what these tests check.
		beforeEach(() => t.prisma.user.deleteMany());
		afterAll(() => t.close());

		test("removes every row when it runs", async () => {
			await createUser(t.prisma, { email: EMAIL });

			await reset(t);

			expect(await t.prisma.user.count()).toBe(0);
		});

		test("keeps the migration history when it runs", async () => {
			await reset(t);

			const migrations = await t.prisma.$queryRaw<{ count: bigint }[]>`
				SELECT count(*) FROM _prisma_migrations`;
			expect(Number(migrations[0].count)).toBeGreaterThan(0);
		});

		test("clears the failed-login counts when it runs", async () => {
			await createUser(t.prisma, { email: EMAIL });
			const attempt = (password: string) =>
				t.api().post("/auth/login").send({ email: EMAIL, password });
			await attempt("Wrong-password-1");
			const blocked = await attempt(TEST_PASSWORD);
			await reset(t);
			await createUser(t.prisma, { email: EMAIL });

			const response = await attempt(TEST_PASSWORD);

			expect(blocked.status).toBe(429);
			expect(response.status).toBe(200);
		});
	});
});
