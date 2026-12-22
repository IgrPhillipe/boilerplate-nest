import { JwtService } from "@nestjs/jwt";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from "vitest";

import { NOW } from "@/tests/fixtures/clock";
import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

import {
	createLimitedTestApp,
	createTestApp,
	login,
	reset,
	type TestApp,
} from "./app";

/** `JWT_ACCESS_EXPIRES_IN` of the e2e project (`vitest.config.mts`). */
const ACCESS_TOKEN_LIFETIME_MS = 15 * 60_000;
const EMAIL = "user@example.com";
const WRONG_PASSWORD = "Wrong-password-1";

describe("Auth", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	beforeEach(async () => {
		await reset(t);
		await createUser(t.prisma, { email: EMAIL });
	});
	afterAll(() => t.close());

	describe("POST /auth/login", () => {
		test("returns an access and a refresh token when the password is right", async () => {
			const response = await t
				.api()
				.post("/auth/login")
				.send({ email: EMAIL, password: TEST_PASSWORD });

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				accessToken: expect.any(String),
				refreshToken: expect.any(String),
			});
		});

		test("saves only a hash of the refresh token when the password is right", async () => {
			const response = await t
				.api()
				.post("/auth/login")
				.send({ email: EMAIL, password: TEST_PASSWORD });

			const row = await t.prisma.user.findFirstOrThrow();
			expect(row.refreshToken).toMatch(/^\$argon2/);
			expect(JSON.stringify(response.body)).not.toContain(row.refreshToken);
		});

		test.each(["USER@Example.com", "  user@example.com ", " User@EXAMPLE.com"])(
			"logs in the same user when the email is sent as %j",
			async (email) => {
				const response = await t
					.api()
					.post("/auth/login")
					.send({ email, password: TEST_PASSWORD });

				expect(response.status).toBe(200);
			},
		);

		test("answers 401 when the password is wrong", async () => {
			const response = await t
				.api()
				.post("/auth/login")
				.send({ email: EMAIL, password: WRONG_PASSWORD });

			expect(response.status).toBe(401);
		});

		test("answers an unknown email exactly like a wrong password", async () => {
			const wrongPassword = await t
				.api()
				.post("/auth/login")
				.send({ email: EMAIL, password: WRONG_PASSWORD });

			const unknownEmail = await t
				.api()
				.post("/auth/login")
				.send({ email: "nobody@example.com", password: TEST_PASSWORD });

			expect(unknownEmail.status).toBe(401);
			expect(unknownEmail.body).toEqual(wrongPassword.body);
		});

		test("answers 400 when the email is empty", async () => {
			const response = await t
				.api()
				.post("/auth/login")
				.send({ email: "", password: TEST_PASSWORD });

			expect(response.status).toBe(400);
		});

		test.each(["josé@example.com", "a!b@example.com"])(
			"logs in a user whose stored email is %s",
			async (email) => {
				await createUser(t.prisma, { email });

				const response = await t
					.api()
					.post("/auth/login")
					.send({ email, password: TEST_PASSWORD });

				expect(response.status).toBe(200);
			},
		);

		test.each([
			{
				problem: "an unknown field is sent",
				body: { email: EMAIL, password: TEST_PASSWORD, role: "ADMIN" },
				field: "role",
				errors: ["Unrecognized key"],
			},
			{
				problem: "the password isn't a string",
				body: { email: EMAIL, password: 12345678 },
				field: "password",
				errors: ["Invalid input: expected string, received number"],
			},
			{
				problem: "the password is missing",
				body: { email: EMAIL },
				field: "password",
				errors: [
					"Invalid input: expected string, received undefined",
					"Too small: expected string to have >=1 characters",
				],
			},
		])("answers 400 when $problem", async ({ body, field, errors }) => {
			const response = await t.api().post("/auth/login").send(body);

			expect(response.status).toBe(400);
			expect(response.body.details.fields).toEqual({ [field]: errors });
		});

		test("answers 400 when the email has a control character", async () => {
			const response = await t
				.api()
				.post("/auth/login")
				.send({ email: "user\u0000@example.com", password: TEST_PASSWORD });

			expect(response.status).toBe(400);
			expect(response.body.details.fields).toEqual({
				email: ["Control characters are not allowed"],
			});
		});
	});

	describe("POST /auth/refresh", () => {
		test("returns a new token pair when the refresh token is valid", async () => {
			const tokens = await login(t, EMAIL);

			const response = await t
				.api()
				.post("/auth/refresh")
				.auth(tokens.refreshToken, { type: "bearer" });

			expect(response.status).toBe(200);
			expect(response.body.refreshToken).not.toBe(tokens.refreshToken);
		});

		test("saves a hash of the new refresh token when the old one is used", async () => {
			const tokens = await login(t, EMAIL);
			const before = await t.prisma.user.findFirstOrThrow();

			await t
				.api()
				.post("/auth/refresh")
				.auth(tokens.refreshToken, { type: "bearer" });

			const after = await t.prisma.user.findFirstOrThrow();
			expect(after.refreshToken).toMatch(/^\$argon2/);
			expect(after.refreshToken).not.toBe(before.refreshToken);
		});

		test("answers 401 when a refresh token is used a second time", async () => {
			const tokens = await login(t, EMAIL);
			await t
				.api()
				.post("/auth/refresh")
				.auth(tokens.refreshToken, { type: "bearer" });

			const response = await t
				.api()
				.post("/auth/refresh")
				.auth(tokens.refreshToken, { type: "bearer" });

			expect(response.status).toBe(401);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().post("/auth/refresh");

			expect(response.status).toBe(401);
		});

		test("answers 401 when an access token is sent instead", async () => {
			const { accessToken } = await login(t, EMAIL);

			const response = await t
				.api()
				.post("/auth/refresh")
				.auth(accessToken, { type: "bearer" });

			expect(response.status).toBe(401);
		});
	});

	describe("POST /auth/logout", () => {
		test("clears the saved refresh token when the user logs out", async () => {
			const tokens = await login(t, EMAIL);

			const response = await t
				.api()
				.post("/auth/logout")
				.auth(tokens.accessToken, { type: "bearer" });

			const row = await t.prisma.user.findFirstOrThrow();
			expect(response.status).toBe(204);
			expect(row.refreshToken).toBeNull();
		});

		test("revokes the refresh token when the user logs out", async () => {
			const tokens = await login(t, EMAIL);
			await t
				.api()
				.post("/auth/logout")
				.auth(tokens.accessToken, { type: "bearer" });

			const response = await t
				.api()
				.post("/auth/refresh")
				.auth(tokens.refreshToken, { type: "bearer" });

			expect(response.status).toBe(401);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().post("/auth/logout");

			expect(response.status).toBe(401);
		});
	});

	describe("Access token", () => {
		test("answers 401 when a refresh token is sent as an access token", async () => {
			const { refreshToken } = await login(t, EMAIL);

			const response = await t
				.api()
				.get("/users")
				.auth(refreshToken, { type: "bearer" });

			expect(response.status).toBe(401);
		});

		test("answers 401 when the token has expired", async () => {
			const { accessToken } = await login(t, EMAIL);
			vi.setSystemTime(Date.now() + ACCESS_TOKEN_LIFETIME_MS + 1_000);

			const response = await t
				.api()
				.get("/users")
				.auth(accessToken, { type: "bearer" });

			expect(response.status).toBe(401);
		});

		test("answers 401 when the token is signed with another secret", async () => {
			const user = await t.prisma.user.findFirstOrThrow();
			const forged = await new JwtService().signAsync(
				{ sub: user.id, email: user.email, jti: "forged" },
				{ secret: "f".repeat(32) },
			);

			const response = await t
				.api()
				.get("/users")
				.auth(forged, { type: "bearer" });

			expect(response.status).toBe(401);
		});

		test("stays valid, like the refresh token, when the stored email changes", async () => {
			const { accessToken, refreshToken } = await login(t, EMAIL);
			const { id } = await t.prisma.user.findFirstOrThrow();
			await t.prisma.user.update({
				where: { id },
				data: { email: "renamed@example.com" },
			});

			const read = await t
				.api()
				.get(`/users/${id}`)
				.auth(accessToken, { type: "bearer" });
			const refreshed = await t
				.api()
				.post("/auth/refresh")
				.auth(refreshToken, { type: "bearer" });

			expect(read.status).toBe(200);
			expect(refreshed.status).toBe(200);
		});

		test("answers 401 when the user was deleted after logging in", async () => {
			const { accessToken } = await login(t, EMAIL);
			await t.prisma.user.updateMany({ data: { deletedAt: NOW } });

			const response = await t
				.api()
				.get("/users")
				.auth(accessToken, { type: "bearer" });

			expect(response.status).toBe(401);
		});
	});
});

describe("Login rate limit", () => {
	const LIMIT = 3;
	let t: TestApp;

	const failLogin = () =>
		t
			.api()
			.post("/auth/login")
			.send({ email: EMAIL, password: WRONG_PASSWORD });

	const useUpTheLimit = async () => {
		for (let attempt = 0; attempt < LIMIT; attempt++) await failLogin();
	};

	beforeAll(async () => {
		t = await createLimitedTestApp(LIMIT);
	});
	beforeEach(async () => {
		await reset(t);
		await createUser(t.prisma, { email: EMAIL });
	});
	afterAll(() => t.close());

	test("answers 429 when an IP goes over the limit", async () => {
		await useUpTheLimit();

		const response = await failLogin();

		expect(response.status).toBe(429);
		expect(response.body).toMatchObject({
			statusCode: 429,
			code: "TOO_MANY_REQUESTS",
		});
	});

	test("leaves other routes open when the login limit is used up", async () => {
		await useUpTheLimit();

		const response = await t.api().get("/health");

		expect(response.status).toBe(200);
	});
});
