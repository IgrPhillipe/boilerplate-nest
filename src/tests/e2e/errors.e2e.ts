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

import { UserMapper } from "@/modules/users/mappers";
import { UsersService } from "@/modules/users/users.service";
import { createUser } from "@/tests/fixtures/users";

import { createTestApp, reset, signIn, type TestApp } from "./app";

/** What a failure inside the app could carry. None of it may reach a client. */
const INTERNAL_DETAIL = "relation users on db-1.internal, password hunter2";

describe("Errors", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	beforeEach(() => reset(t));
	afterEach(() => vi.restoreAllMocks());
	afterAll(() => t.close());

	test("answers 400 with the codes and params of each field", async () => {
		const admin = await signIn(t, {
			email: "admin@example.com",
			role: "ADMIN",
		});

		const response = await t
			.api()
			.post("/users")
			.auth(admin.token, { type: "bearer" })
			.send({ email: "nope", password: "short", role: "ROOT", extra: 1 });

		expect(response.status).toBe(400);
		expect(response.body).toEqual({
			statusCode: 400,
			code: "VALIDATION_ERROR",
			message: "Validation failed",
			details: {
				fields: expect.objectContaining({ extra: ["Unrecognized key"] }),
				issues: {
					email: [{ code: "isEmail" }],
					password: [{ code: "minLength", params: { min: 8 } }],
					role: [{ code: "isIn", params: { values: ["USER", "ADMIN"] } }],
					extra: [{ code: "whitelistValidation" }],
				},
			},
		});
	});

	test("answers 400 with the envelope when the JSON is malformed", async () => {
		const response = await t
			.api()
			.post("/auth/login")
			.set("Content-Type", "application/json")
			.send('{"email":');

		expect(response.status).toBe(400);
		expect(response.body).toEqual({
			statusCode: 400,
			code: "VALIDATION_ERROR",
			message: expect.any(String),
		});
	});

	test("answers 413 with the envelope when the body is too large", async () => {
		const response = await t
			.api()
			.post("/auth/login")
			.send({ email: "a".repeat(200_000) });

		expect(response.status).toBe(413);
		expect(response.body).toMatchObject({ code: "VALIDATION_ERROR" });
	});

	test("answers 401 when a guard refuses the request", async () => {
		const response = await t.api().get("/users");

		expect(response.status).toBe(401);
		expect(response.body).toEqual({
			statusCode: 401,
			code: "UNAUTHORIZED",
			message: "Unauthorized",
		});
	});

	test("answers 403 when the role isn't enough", async () => {
		const user = await signIn(t, { email: "user@example.com" });

		const response = await t
			.api()
			.post("/users")
			.auth(user.token, { type: "bearer" })
			.send({});

		expect(response.status).toBe(403);
		expect(response.body).toEqual({
			statusCode: 403,
			code: "FORBIDDEN",
			message: "Insufficient role",
		});
	});

	test("answers 404 when the route is unknown", async () => {
		const response = await t.api().get("/nope");

		expect(response.status).toBe(404);
		expect(response.body).toEqual({
			statusCode: 404,
			code: "NOT_FOUND",
			message: "Cannot GET /nope",
		});
	});

	test("answers 409 when the database refuses a duplicate", async () => {
		const admin = await signIn(t, {
			email: "admin@example.com",
			role: "ADMIN",
		});
		await createUser(t.prisma, { email: "taken@example.com" });

		const response = await t
			.api()
			.post("/users")
			.auth(admin.token, { type: "bearer" })
			.send({ email: "taken@example.com", password: "Password@1234" });

		expect(response.status).toBe(409);
		expect(response.body).toEqual({
			statusCode: 409,
			code: "CONFLICT",
			message: "This email is already in use",
			details: { field: "email" },
		});
	});

	test("answers a bare 500 and logs no user data when a CHECK refuses the row", async () => {
		const admin = await signIn(t, {
			email: "admin@example.com",
			role: "ADMIN",
		});
		const log = vi.spyOn(Logger.prototype, "error").mockReturnValue();
		// A bug that skips normalizeEmail.
		vi.spyOn(UserMapper, "toCreateData").mockReturnValue({
			email: "Refused@example.com",
			password: "fixture-password-hash",
		});

		const response = await t
			.api()
			.post("/users")
			.auth(admin.token, { type: "bearer" })
			.send({ email: "refused@example.com", password: "Password@1234" });

		expect(response.status).toBe(500);
		expect(response.body).toEqual({
			statusCode: 500,
			code: "INTERNAL_ERROR",
			message: "Internal server error",
		});
		const logged = JSON.stringify(log.mock.calls);
		expect(logged).toContain("PrismaClientKnownRequestError");
		expect(logged).not.toMatch(/refused@example|fixture-password-hash/i);
	});

	test("answers a HEAD error with the status and no body", async () => {
		const response = await t.api().head("/users");

		expect(response.status).toBe(401);
		expect(response.text).toBeUndefined();
	});
});

describe("Unknown errors", () => {
	let t: TestApp;
	const failing = {
		findByEmail: () => {
			throw Object.assign(new Error(INTERNAL_DETAIL), {
				detail: "Key (email)=(someone@example.com)",
			});
		},
	};

	beforeAll(async () => {
		t = await createTestApp({
			override: [{ provide: UsersService, useValue: failing }],
		});
	});
	afterEach(() => vi.restoreAllMocks());
	afterAll(() => t.close());

	test("answers a bare 500 and logs the error without the request's data", async () => {
		const log = vi.spyOn(Logger.prototype, "error").mockReturnValue();

		const response = await t
			.api()
			.post("/auth/login")
			.send({ email: "someone@example.com", password: "Password@1234" });

		expect(response.status).toBe(500);
		expect(response.body).toEqual({
			statusCode: 500,
			code: "INTERNAL_ERROR",
			message: "Internal server error",
		});
		const logged = JSON.stringify(log.mock.calls);
		expect(logged).toContain(INTERNAL_DETAIL);
		expect(logged).not.toMatch(/someone@example\.com|Password@1234/);
	});
});
