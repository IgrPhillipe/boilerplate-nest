import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	onTestFinished,
	test,
	vi,
} from "vitest";

import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

import { createTestApp, login, reset, type TestApp } from "./app";

/** `JWT_ACCESS_EXPIRES_IN` of the e2e project (`vitest.config.mts`). */
const ACCESS_TOKEN_LIFETIME_MS = 15 * 60_000;
const EMAIL = "user@example.com";
const WRONG_PASSWORD = "Wrong-password-1";

const sendLogin = (app: TestApp, email: string, password = WRONG_PASSWORD) =>
	app.api().post("/auth/login").send({ email, password });

describe("Auth", () => {
	let t: TestApp;

	const refresh = (token: string) =>
		t.api().post("/auth/refresh").auth(token, { type: "bearer" });

	beforeAll(async () => {
		t = await createTestApp();
		// One server for all the requests: Supertest drops some sent together otherwise.
		await t.app.listen(0);
	});
	beforeEach(async () => {
		await reset(t);
		await createUser(t.prisma, { email: EMAIL });
	});
	afterAll(() => t.close());

	test("logs in whatever the case of the email, and saves only a hash of the refresh token", async () => {
		const response = await sendLogin(t, " USER@Example.com ", TEST_PASSWORD);

		const row = await t.prisma.user.findFirstOrThrow();
		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			accessToken: expect.any(String),
			refreshToken: expect.any(String),
		});
		expect(row.refreshToken).toMatch(/^\$argon2/);
	});

	test("answers the same 401 to a wrong password and to an unknown email", async () => {
		const wrongPassword = await sendLogin(t, EMAIL);
		const unknownEmail = await sendLogin(t, "nobody@example.com");

		expect(wrongPassword.status).toBe(401);
		expect(unknownEmail.status).toBe(401);
		expect(unknownEmail.body).toEqual(wrongPassword.body);
	});

	test("takes each refresh token once", async () => {
		const { refreshToken } = await login(t, EMAIL);

		const first = await refresh(refreshToken);
		const reused = await refresh(refreshToken);
		const rotated = await refresh(first.body.refreshToken);

		expect(first.status).toBe(200);
		expect(reused.status).toBe(401);
		expect(rotated.status).toBe(200);
	});

	test("refuses the refresh token after a logout", async () => {
		const { accessToken, refreshToken } = await login(t, EMAIL);

		const logout = await t
			.api()
			.post("/auth/logout")
			.auth(accessToken, { type: "bearer" });
		const refreshed = await refresh(refreshToken);

		expect(logout.status).toBe(204);
		expect(refreshed.status).toBe(401);
	});

	test("answers 401 when the access token has expired", async () => {
		const { accessToken } = await login(t, EMAIL);
		vi.setSystemTime(Date.now() + ACCESS_TOKEN_LIFETIME_MS + 1_000);

		const response = await t
			.api()
			.get("/users/me")
			.auth(accessToken, { type: "bearer" });

		expect(response.status).toBe(401);
	});

	test("checks 10 wrong passwords of an email at most, then refuses the right one too", async () => {
		const email = "guessed@example.com";
		await createUser(t.prisma, { email });

		const guesses = await Promise.all(
			Array.from({ length: 15 }, () => sendLogin(t, email)),
		);
		const right = await sendLogin(t, email, TEST_PASSWORD);

		const statuses = guesses.map(({ status }) => status);
		expect(statuses.filter((status) => status === 401)).toHaveLength(10);
		expect(statuses.filter((status) => status === 429)).toHaveLength(5);
		expect(right.status).toBe(429);
		expect(Number(right.headers["retry-after"])).toBeGreaterThan(0);
	});

	test("limits the wrong passwords of an address over every email, and counts no right one", async () => {
		const limited = await createTestApp({
			env: { LOGIN_FAILURE_LIMIT_PER_IP: 2 },
		});
		onTestFinished(() => limited.close());

		const statuses = [
			(await sendLogin(limited, "first@example.com")).status,
			(await sendLogin(limited, EMAIL, TEST_PASSWORD)).status,
			(await sendLogin(limited, "second@example.com")).status,
			(await sendLogin(limited, "third@example.com")).status,
		];

		expect(statuses).toEqual([401, 200, 401, 429]);
	});
});
