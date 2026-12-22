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

/** What the log keeps of a failed check: why, as a code alone. */
const loggedFailure = (code: string) => ({
	error: {
		type: "ServiceUnavailableException",
		message: "The database isn't ready",
		stack: expect.any(String),
		cause: { message: code },
	},
});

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

	test.each([
		["stop", "ECONNREFUSED"],
		["hang", "TIMEOUT"],
	] as const)(
		"answers ok on /health and 503 on /health/ready when the database %ss, and logs %s",
		async (failure, code) => {
			const log = vi.spyOn(Logger.prototype, "error");
			await database[failure]();

			const health = await t.api().get("/health");
			const ready = await t.api().get("/health/ready");

			expect(health.status).toBe(200);
			expect(ready.status).toBe(503);
			expect(ready.body).toEqual(UNAVAILABLE);
			expect(log).toHaveBeenCalledWith(
				loggedFailure(code),
				"Request failed with an error",
			);
		},
	);

	test("holds one connection when many readiness requests wait for the database", async () => {
		await t.app.listen(0);
		database.hang();

		const responses = await Promise.all(
			Array.from({ length: 20 }, () => t.api().get("/health/ready")),
		);

		expect(new Set(responses.map(({ status }) => status))).toEqual(
			new Set([503]),
		);
		expect(database.connections().accepted).toBe(1);
	});
});

describe("Health with a database that refuses the app", () => {
	let t: TestApp | undefined;

	afterEach(async () => {
		vi.restoreAllMocks();
		await t?.close();
	});

	test.each([
		["28P01", { username: "stranger", password: "wrong-password" }],
		["3D000", { pathname: "/missing_database" }],
	])(
		"logs %s, and not the host, user or database, when the URL has %j",
		async (code, wrong) => {
			const url = new URL(validateEnv(process.env).DATABASE_URL);
			const { href } = Object.assign(url, wrong);
			t = await createTestApp({ env: { DATABASE_URL: href } });
			const log = vi.spyOn(Logger.prototype, "error");

			const ready = await t.api().get("/health/ready");

			expect(ready.status).toBe(503);
			expect(ready.body).toEqual(UNAVAILABLE);
			expect(log).toHaveBeenCalledWith(
				loggedFailure(code),
				"Request failed with an error",
			);
			expect(JSON.stringify(log.mock.calls)).not.toMatch(
				/stranger|wrong-password|missing_database/,
			);
		},
	);
});
