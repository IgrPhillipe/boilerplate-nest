import { once } from "node:events";
import { type AddressInfo, createServer } from "node:net";

import { Logger } from "@nestjs/common";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	onTestFinished,
	test,
	vi,
} from "vitest";

import { UsersService } from "@/modules/users/users.service";

import { createTestApp, type TestApp } from "./app";

describe("Errors", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	afterEach(() => vi.restoreAllMocks());
	afterAll(() => t.close());

	test("answers 400 with the messages of each field, and no sent value", async () => {
		const response = await t
			.api()
			.post("/auth/login")
			.send({ email: "", password: 12345678, role: "hunter2" });

		expect(response.status).toBe(400);
		expect(response.body).toEqual({
			statusCode: 400,
			code: "VALIDATION_ERROR",
			message: "Validation failed",
			details: {
				fields: {
					email: ["Too small: expected string to have >=1 characters"],
					password: ["Invalid input: expected string, received number"],
					"": ['Unrecognized key: "role"'],
				},
			},
		});
	});

	test("answers a bare 500, and logs a Prisma error without the data of its query", async () => {
		const log = vi.spyOn(Logger.prototype, "error").mockReturnValue();
		// Prisma quotes the whole query in the message of this error.
		const data = { email: "someone@example.com", password: "hunter2" };
		vi.spyOn(t.app.get(UsersService), "findByEmail").mockImplementation(() =>
			t.prisma.user.create({ data: { ...data, unknown: 1 } as never }),
		);

		const response = await t.api().post("/auth/login").send(data);

		expect(response.status).toBe(500);
		expect(response.body).toEqual({
			statusCode: 500,
			code: "INTERNAL_ERROR",
			message: "Internal server error",
		});
		const logged = JSON.stringify(log.mock.calls);
		expect(logged).toContain("PrismaClientValidationError");
		expect(logged).not.toMatch(/someone@example\.com|hunter2/);
	});

	test("answers 200 on /health/ready when the database answers", async () => {
		const response = await t.api().get("/health/ready");

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ status: "ok" });
	});

	test("answers 503 on /health/ready in time, without the reason, when the database hangs", async () => {
		const silent = createServer().listen(0, "127.0.0.1");
		await once(silent, "listening");
		const { port } = silent.address() as AddressInfo;
		const hanging = await createTestApp({
			env: { DATABASE_URL: `postgresql://app:app@127.0.0.1:${port}/app` },
		});
		onTestFinished(async () => {
			await hanging.close();
			silent.close();
		});
		const start = performance.now();

		const response = await hanging.api().get("/health/ready");

		expect(performance.now() - start).toBeLessThan(4_000);
		expect(response.status).toBe(503);
		expect(response.body).toEqual({
			statusCode: 503,
			code: "INTERNAL_ERROR",
			message: "Service Unavailable",
		});
	});
});
