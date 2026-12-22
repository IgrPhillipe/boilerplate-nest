import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from "vitest";

import {
	LOGIN_FAILURE_LIMIT,
	LOGIN_FAILURE_WINDOW_MS,
} from "@/modules/auth/login-attempts.service";
import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

import {
	createLimitedTestApp,
	createTestApp,
	reset,
	type TestApp,
} from "./app";

const EMAIL = "user@example.com";
const OTHER_EMAIL = "other@example.com";
const WRONG_PASSWORD = "Wrong-password-1";

type Login = { email?: unknown; password?: string; forwardedFor?: string };

const sendLogin = (
	t: TestApp,
	{ email = EMAIL, password = WRONG_PASSWORD, forwardedFor }: Login = {},
) => {
	const request = t.api().post("/auth/login");
	if (forwardedFor) request.set("X-Forwarded-For", forwardedFor);
	return request.send({ email, password });
};

/** Sends one login after the other and returns their statuses. */
const statusesOf = async (t: TestApp, logins: Login[]) => {
	const statuses: number[] = [];
	for (const login of logins) statuses.push((await sendLogin(t, login)).status);
	return statuses;
};

const times = <T>(count: number, item: (index: number) => T) =>
	Array.from({ length: count }, (_, index) => item(index));

const count = (statuses: number[], status: number) =>
	statuses.filter((each) => each === status).length;

describe("Login limit per email and address", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
		// Supertest opens a server per request otherwise, which drops parallel ones.
		await t.app.listen(0);
	});
	beforeEach(async () => {
		await reset(t);
		await createUser(t.prisma, { email: EMAIL });
		await createUser(t.prisma, { email: OTHER_EMAIL });
	});
	afterAll(() => t.close());

	const useUpTheLimit = (login: Login = {}) =>
		statusesOf(
			t,
			times(LOGIN_FAILURE_LIMIT, () => login),
		);

	test("answers 429 with Retry-After past the limit, even to the right password", async () => {
		const failures = await useUpTheLimit();

		const response = await sendLogin(t, { password: TEST_PASSWORD });

		expect(count(failures, 401)).toBe(LOGIN_FAILURE_LIMIT);
		expect(response.status).toBe(429);
		const retryAfter = Number(response.headers["retry-after"]);
		expect(retryAfter).toBeGreaterThan(LOGIN_FAILURE_WINDOW_MS / 1000 - 60);
		expect(retryAfter).toBeLessThanOrEqual(LOGIN_FAILURE_WINDOW_MS / 1000);
		expect(response.body).toEqual({
			statusCode: 429,
			code: "TOO_MANY_REQUESTS",
			message: "Too many failed attempts. Try again later.",
			details: { retryAfterSeconds: retryAfter },
		});
	});

	test("logs in again when the window ends", async () => {
		await useUpTheLimit();
		vi.setSystemTime(Date.now() + LOGIN_FAILURE_WINDOW_MS);

		const response = await sendLogin(t, { password: TEST_PASSWORD });

		expect(response.status).toBe(200);
	});

	test("leaves another account of the same address, and the other routes, open", async () => {
		await useUpTheLimit();

		const other = await sendLogin(t, {
			email: OTHER_EMAIL,
			password: TEST_PASSWORD,
		});
		const health = await t.api().get("/health");

		expect(other.status).toBe(200);
		expect(health.status).toBe(200);
	});

	test("counts an email with other capitals and spaces as the same one", async () => {
		const spellings = [
			"USER@example.com",
			" user@Example.com",
			"User@EXAMPLE.com ",
		];
		const failures = await statusesOf(
			t,
			times(LOGIN_FAILURE_LIMIT, (i) => ({ email: spellings[i % 3] })),
		);

		const response = await sendLogin(t);

		expect(count(failures, 401)).toBe(LOGIN_FAILURE_LIMIT);
		expect(response.status).toBe(429);
	});

	test("ignores a forged X-Forwarded-For when no proxy is trusted", async () => {
		const statuses = await statusesOf(
			t,
			times(LOGIN_FAILURE_LIMIT + 1, (i) => ({
				forwardedFor: `203.0.113.${i}`,
			})),
		);

		expect(statuses.at(-1)).toBe(429);
	});

	test("limits an unknown email exactly like a known one", async () => {
		const known = await useUpTheLimit();
		const unknown = await useUpTheLimit({ email: "nobody@example.com" });

		const knownBlocked = await sendLogin(t);
		const unknownBlocked = await sendLogin(t, { email: "nobody@example.com" });

		expect(unknown).toEqual(known);
		expect(unknownBlocked.status).toBe(429);
		expect({ ...unknownBlocked.body, details: null }).toEqual({
			...knownBlocked.body,
			details: null,
		});
	});

	test("clears the failures of an email when it logs in", async () => {
		const almost = times(LOGIN_FAILURE_LIMIT - 1, () => ({}));
		await statusesOf(t, almost);
		await sendLogin(t, { password: TEST_PASSWORD }).expect(200);

		const statuses = await statusesOf(t, [...almost, {}]);

		expect(count(statuses, 401)).toBe(LOGIN_FAILURE_LIMIT);
	});

	test("checks no more passwords than the limit when guesses arrive together", async () => {
		const responses = await Promise.all(
			times(LOGIN_FAILURE_LIMIT * 3, () => sendLogin(t)),
		);

		const statuses = responses.map(({ status }) => status);
		expect(count(statuses, 401)).toBe(LOGIN_FAILURE_LIMIT);
		expect(count(statuses, 429)).toBe(LOGIN_FAILURE_LIMIT * 2);
	});
});

describe("Login limit per address", () => {
	const LIMIT = 3;
	let t: TestApp;

	beforeAll(async () => {
		t = await createLimitedTestApp(LIMIT);
		await t.app.listen(0);
	});
	beforeEach(async () => {
		await reset(t);
		await createUser(t.prisma, { email: EMAIL });
		await createUser(t.prisma, { email: OTHER_EMAIL });
	});
	afterAll(() => t.close());

	const strangers = (howMany: number) =>
		times(howMany, (i) => ({ email: `stranger-${i}@example.com` }));

	test("blocks every account of an address past the limit, and not before", async () => {
		await statusesOf(t, strangers(LIMIT - 1));
		const before = await sendLogin(t, { password: TEST_PASSWORD });
		await sendLogin(t);

		const after = await sendLogin(t, {
			email: OTHER_EMAIL,
			password: TEST_PASSWORD,
		});

		expect(before.status).toBe(200);
		expect(after.status).toBe(429);
	});

	test("checks no more passwords than the limit when guesses at many emails arrive together", async () => {
		const responses = await Promise.all(
			strangers(LIMIT * 3).map((stranger) => sendLogin(t, stranger)),
		);

		const statuses = responses.map(({ status }) => status);
		expect(count(statuses, 401)).toBe(LIMIT);
		expect(count(statuses, 429)).toBe(LIMIT * 2);
	});

	test("keeps the count of the address when one of its accounts logs in", async () => {
		await statusesOf(t, strangers(LIMIT - 1));
		await sendLogin(t, { password: TEST_PASSWORD }).expect(200);
		await sendLogin(t);

		const response = await sendLogin(t, { password: TEST_PASSWORD });

		expect(response.status).toBe(429);
	});

	test.each([undefined, null, "", 42, ["a@b.co"], "user\u0000@example.com"])(
		"answers 400 without counting when the email is %j",
		async (email) => {
			const body = { email, password: WRONG_PASSWORD };
			const malformed = await Promise.all(
				times(LIMIT + 1, () => t.api().post("/auth/login").send(body)),
			);

			const response = await sendLogin(t, { password: TEST_PASSWORD });

			expect(new Set(malformed.map(({ status }) => status))).toEqual(
				new Set([400]),
			);
			expect(response.status).toBe(200);
		},
	);
});

describe("Login limit behind one trusted proxy", () => {
	const LIMIT = 3;
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp({
			env: { TRUST_PROXY_HOPS: 1, LOGIN_FAILURE_LIMIT_PER_IP: LIMIT },
		});
	});
	beforeEach(async () => {
		await reset(t);
		await createUser(t.prisma, { email: EMAIL });
	});
	afterAll(() => t.close());

	test("counts by the address the proxy added, whatever the client put before it", async () => {
		const failures = await statusesOf(
			t,
			times(LIMIT, (i) => ({ forwardedFor: `198.51.100.${i}, 203.0.113.1` })),
		);

		const [same, another] = await statusesOf(t, [
			{ password: TEST_PASSWORD, forwardedFor: "198.51.100.9, 203.0.113.1" },
			{ password: TEST_PASSWORD, forwardedFor: "203.0.113.1, 203.0.113.2" },
		]);

		expect(count(failures, 401)).toBe(LIMIT);
		expect(same).toBe(429);
		expect(another).toBe(200);
	});

	test("counts the addresses of one IPv6 /64 as one client", async () => {
		await statusesOf(
			t,
			times(LIMIT, (i) => ({ forwardedFor: `2001:db8:0:1::${i}` })),
		);

		const [same, another] = await statusesOf(t, [
			{ password: TEST_PASSWORD, forwardedFor: "2001:db8:0:1:ffff::9" },
			{ password: TEST_PASSWORD, forwardedFor: "2001:db8:0:2::1" },
		]);

		expect(same).toBe(429);
		expect(another).toBe(200);
	});
});
