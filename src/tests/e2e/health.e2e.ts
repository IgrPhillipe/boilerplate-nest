import { Logger } from "@nestjs/common";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from "vitest";

import { validateEnv } from "@/config";
import { startPostgresProxy } from "@/tests/fixtures/postgres-proxy";

import { createTestApp, type TestApp } from "./app";

const UNAVAILABLE = {
	statusCode: 503,
	code: "INTERNAL_ERROR",
	message: "Service Unavailable",
};

describe("Health", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	afterAll(() => t.close());

	test.each(["/health", "/health/ready"])(
		"answers ok on %s when no token is sent, because the route is public",
		async (path) => {
			const response = await t.api().get(path);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({ status: "ok" });
		},
	);
});

describe("Health without a database", () => {
	let t: TestApp;
	let database: Awaited<ReturnType<typeof startPostgresProxy>>;

	beforeEach(async () => {
		database = await startPostgresProxy(validateEnv(process.env).DATABASE_URL);
		t = await createTestApp({ env: { DATABASE_URL: database.url } });
		// Opens the connection the test then breaks.
		await t.api().get("/health/ready").expect(200);
	});
	afterEach(async () => {
		vi.restoreAllMocks();
		await database.stop();
		await t.close();
	});

	test.each(["stop", "hang"] as const)(
		"answers ok on /health and 503 on /health/ready when the database %ss",
		async (failure) => {
			const log = vi.spyOn(Logger.prototype, "error");
			await database[failure]();

			const health = await t.api().get("/health");
			const ready = await t.api().get("/health/ready");

			expect(health.status).toBe(200);
			expect(ready.status).toBe(503);
			expect(ready.body).toEqual(UNAVAILABLE);
			expect(log).toHaveBeenCalledWith(
				{
					error: expect.objectContaining({
						message: "The database isn't ready",
						cause: expect.any(Object),
					}),
				},
				"Request failed with an error",
			);
		},
	);

	test("sends one query when many readiness requests wait for it", async () => {
		await t.app.listen(0);
		const query = vi.spyOn(t.prisma, "$queryRaw");
		database.hang();

		const responses = await Promise.all(
			Array.from({ length: 20 }, () => t.api().get("/health/ready")),
		);

		expect(new Set(responses.map(({ status }) => status))).toEqual(
			new Set([503]),
		);
		expect(query).toHaveBeenCalledTimes(1);
	});
});
