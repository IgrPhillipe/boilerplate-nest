import type { Test as Request } from "supertest";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from "vitest";

import { LOGIN_FAILURE_LIMIT } from "@/modules/auth/login-attempts.service";
import { NOW } from "@/tests/fixtures/clock";
import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

import {
	createLimitedTestApp,
	createTestApp,
	login,
	reset,
	type TestApp,
	type TokenPair,
} from "./app";

type Account = TokenPair & { id: string };

const NEW_PASSWORD = "Fixture-password-2";
const WRONG_PASSWORD = "Wrong-password-1";
const WRONG_CURRENT_PASSWORD = {
	statusCode: 400,
	code: "INVALID_CREDENTIALS",
	message: "The current password is wrong",
};

/** The routes that check the current password, with a change each accepts. */
const OWN_ROUTES = [
	{ path: "/users/me/password", change: { newPassword: NEW_PASSWORD } },
	{ path: "/users/me/email", change: { email: "renamed@example.com" } },
];

const signInFully = async (
	t: TestApp,
	data: { email: string; role?: "ADMIN" },
): Promise<Account> => {
	const { id } = await createUser(t.prisma, data);
	return { id, ...(await login(t, data.email)) };
};

const patch = (
	t: TestApp,
	{ path, by, body }: { path: string; by: Account; body: object },
) => t.api().patch(path).auth(by.accessToken, { type: "bearer" }).send(body);

const statusOfLogin = async (t: TestApp, email: string, password: string) =>
	(await t.api().post("/auth/login").send({ email, password })).status;

const statusOfRefresh = async (t: TestApp, { refreshToken }: TokenPair) =>
	(await t.api().post("/auth/refresh").auth(refreshToken, { type: "bearer" }))
		.status;

const stored = (t: TestApp, { id }: Account) =>
	t.prisma.user.findUniqueOrThrow({ where: { id } });

/** Waits until `count` requests are stopped at a write by the lock of another one. */
const untilBlocked = (t: TestApp, count: number) =>
	vi.waitFor(
		async () => {
			const [{ blocked }] = await t.prisma.$queryRaw<{ blocked: number }[]>`
				SELECT count(*)::int AS blocked FROM pg_stat_activity
				WHERE datname = current_database()
					AND cardinality(pg_blocking_pids(pid)) > 0`;
			expect(blocked).toBe(count);
		},
		{ timeout: 5_000 },
	);

/**
 * Sends both requests and saves `first` between the check and the write of
 * `second`: with the row locked, both read it and then queue up to write it,
 * and Postgres serves that queue in order.
 */
const saveInBetween = async (
	t: TestApp,
	{
		account,
		first,
		second,
	}: { account: Account; first: () => Request; second: () => Request },
) => {
	const sent = await t.prisma.$transaction(
		async (tx) => {
			await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${account.id} FOR UPDATE`;
			// A Supertest request is only sent once it has a `then`.
			const change = first().then((response) => response);
			await untilBlocked(t, 1);
			const overtaken = second().then((response) => response);
			await untilBlocked(t, 2);
			return [change, overtaken];
		},
		{ timeout: 15_000 },
	);
	return Promise.all(sent);
};

describe("User credentials", () => {
	let t: TestApp;
	let admin: Account;
	let user: Account;
	let other: Account;

	beforeAll(async () => {
		t = await createTestApp();
		// Supertest opens a server per request otherwise, which drops parallel ones.
		await t.app.listen(0);
	});
	beforeEach(async () => {
		await reset(t);
		admin = await signInFully(t, { email: "admin@example.com", role: "ADMIN" });
		user = await signInFully(t, { email: "user@example.com" });
		other = await signInFully(t, { email: "other@example.com" });
	});
	afterAll(() => t.close());

	const softDelete = ({ id }: Account) =>
		t.prisma.user.update({ where: { id }, data: { deletedAt: NOW } });

	describe("PATCH /users/me/password", () => {
		const path = "/users/me/password";
		const body = { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD };

		test.each([
			{ role: "USER", caller: () => user, email: "user@example.com" },
			{ role: "ADMIN", caller: () => admin, email: "admin@example.com" },
		])(
			"replaces the old password when a caller with the role $role sends it",
			async ({ caller, email }) => {
				const response = await patch(t, { path, by: caller(), body });

				expect(response.status).toBe(204);
				expect(response.text).toBe("");
				expect((await stored(t, caller())).password).toMatch(/^\$argon2/);
				expect(await statusOfLogin(t, email, TEST_PASSWORD)).toBe(401);
				expect(await statusOfLogin(t, email, NEW_PASSWORD)).toBe(200);
			},
		);

		test("ends the refresh token, and leaves the access token until it expires", async () => {
			await patch(t, { path, by: user, body }).expect(204);

			const me = await t
				.api()
				.get("/users/me")
				.auth(user.accessToken, { type: "bearer" });

			expect(await statusOfRefresh(t, user)).toBe(401);
			expect((await stored(t, user)).refreshToken).toBeNull();
			expect(me.status).toBe(200);
		});

		test("leaves the other accounts signed in", async () => {
			await patch(t, { path, by: user, body }).expect(204);

			expect(await statusOfRefresh(t, other)).toBe(200);
		});

		test("saves one of two changes sent at once with the same current password", async () => {
			const passwords = ["Fixture-password-3", "Fixture-password-4"];

			const responses = await Promise.all(
				passwords.map((newPassword) =>
					patch(t, { path, by: user, body: { ...body, newPassword } }),
				),
			);

			const statuses = responses.map(({ status }) => status);
			const logins = await Promise.all(
				passwords.map((password) =>
					statusOfLogin(t, "user@example.com", password),
				),
			);
			expect([...statuses].sort()).toEqual([204, 400]);
			expect(logins).toEqual(
				statuses.map((status) => (status === 204 ? 200 : 401)),
			);
		});

		test.each([
			{
				problem: "the new password is too short",
				change: { newPassword: "short" },
				field: "newPassword",
			},
			{
				problem: "the new password isn't a string",
				change: { newPassword: 12345678 },
				field: "newPassword",
			},
			{
				problem: "the current password is missing",
				change: { currentPassword: undefined },
				field: "currentPassword",
			},
			{
				problem: "an unknown field is sent",
				change: { email: "renamed@example.com" },
				field: "email",
			},
		])("answers 400 when $problem", async ({ change, field }) => {
			const response = await patch(t, {
				path,
				by: user,
				body: { ...body, ...change },
			});

			expect(response.status).toBe(400);
			expect(response.body.code).toBe("VALIDATION_ERROR");
			expect(Object.keys(response.body.details.fields)).toEqual([field]);
		});
	});

	describe("PATCH /users/me/email", () => {
		const path = "/users/me/email";
		const body = {
			currentPassword: TEST_PASSWORD,
			email: "renamed@example.com",
		};

		test.each([
			{ role: "USER", caller: () => user, old: "user@example.com" },
			{ role: "ADMIN", caller: () => admin, old: "admin@example.com" },
		])(
			"moves the login to the new email when a caller with the role $role sends it",
			async ({ role, caller, old }) => {
				const response = await patch(t, { path, by: caller(), body });

				expect(response.status).toBe(200);
				expect(response.body).toMatchObject({
					id: caller().id,
					email: "renamed@example.com",
					role,
				});
				expect(JSON.stringify(response.body)).not.toMatch(
					/password|argon2|refreshToken/i,
				);
				expect(await statusOfLogin(t, old, TEST_PASSWORD)).toBe(401);
				expect(
					await statusOfLogin(t, "renamed@example.com", TEST_PASSWORD),
				).toBe(200);
			},
		);

		test("keeps the session open", async () => {
			await patch(t, { path, by: user, body }).expect(200);

			expect(await statusOfRefresh(t, user)).toBe(200);
		});

		test("saves the email without outer spaces and in lower case", async () => {
			const response = await patch(t, {
				path,
				by: user,
				body: { ...body, email: "  Renamed@Example.COM " },
			});

			expect(response.status).toBe(200);
			expect(response.body.email).toBe("renamed@example.com");
			expect((await stored(t, user)).email).toBe("renamed@example.com");
		});

		test.each(["other@example.com", " OTHER@example.com "])(
			"answers 409 and keeps the email when %j is taken",
			async (email) => {
				const response = await patch(t, {
					path,
					by: user,
					body: { ...body, email },
				});

				expect(response.status).toBe(409);
				expect(response.body).toEqual({
					statusCode: 409,
					code: "CONFLICT",
					message: "This email is already in use",
					details: { field: "email" },
				});
				expect((await stored(t, user)).email).toBe("user@example.com");
			},
		);

		test("says nothing about a taken email when the current password is wrong", async () => {
			const response = await patch(t, {
				path,
				by: user,
				body: { currentPassword: WRONG_PASSWORD, email: "other@example.com" },
			});

			expect(response.body).toEqual(WRONG_CURRENT_PASSWORD);
		});

		test("accepts the email the account already has", async () => {
			const response = await patch(t, {
				path,
				by: user,
				body: { ...body, email: "User@example.com" },
			});

			expect(response.status).toBe(200);
			expect(response.body.email).toBe("user@example.com");
		});

		test.each([
			{
				problem: "the email domain has no dot",
				change: { email: "renamed@example" },
				field: "email",
			},
			{
				problem: "the email has a control character",
				change: { email: "renamed\u0000@example.com" },
				field: "email",
			},
			{
				problem: "the current password isn't a string",
				change: { currentPassword: 12345678 },
				field: "currentPassword",
			},
			{
				problem: "the email is missing",
				change: { email: undefined },
				field: "email",
			},
			{
				problem: "an unknown field is sent",
				change: { role: "ADMIN" },
				field: "role",
			},
		])("answers 400 when $problem", async ({ change, field }) => {
			const response = await patch(t, {
				path,
				by: user,
				body: { ...body, ...change },
			});

			expect(response.status).toBe(400);
			expect(response.body.code).toBe("VALIDATION_ERROR");
			expect(Object.keys(response.body.details.fields)).toEqual([field]);
		});
	});

	describe.each(OWN_ROUTES)("PATCH $path", ({ path, change }) => {
		const attempt = (currentPassword: string) =>
			patch(t, { path, by: user, body: { currentPassword, ...change } });

		const failLogins = async (count: number) => {
			for (let i = 0; i < count; i++) {
				await statusOfLogin(t, "user@example.com", WRONG_PASSWORD);
			}
		};

		test("changes nothing and answers a 400 of its own when the current password is wrong", async () => {
			const before = await stored(t, user);

			const response = await attempt(WRONG_PASSWORD);

			expect(response.status).toBe(400);
			expect(response.body).toEqual(WRONG_CURRENT_PASSWORD);
			expect(await stored(t, user)).toEqual(before);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t
				.api()
				.patch(path)
				.send({ currentPassword: TEST_PASSWORD, ...change });

			expect(response.status).toBe(401);
		});

		test("answers 401 when the caller was deleted", async () => {
			await softDelete(user);
			const before = await stored(t, user);

			const response = await attempt(TEST_PASSWORD);

			expect(response.status).toBe(401);
			expect(await stored(t, user)).toEqual(before);
		});

		test("blocks the login, and itself, after too many wrong current passwords", async () => {
			const statuses: number[] = [];
			for (let i = 0; i < LOGIN_FAILURE_LIMIT; i++) {
				statuses.push((await attempt(WRONG_PASSWORD)).status);
			}

			const blocked = await attempt(TEST_PASSWORD);

			expect(new Set(statuses)).toEqual(new Set([400]));
			expect(blocked.status).toBe(429);
			expect(blocked.body.code).toBe("TOO_MANY_REQUESTS");
			expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
			expect(await statusOfLogin(t, "user@example.com", TEST_PASSWORD)).toBe(
				429,
			);
			expect(await statusOfLogin(t, "other@example.com", TEST_PASSWORD)).toBe(
				200,
			);
		});

		test("refuses the right password after too many failed logins", async () => {
			await failLogins(LOGIN_FAILURE_LIMIT);

			const response = await attempt(TEST_PASSWORD);

			expect(response.status).toBe(429);
		});

		test("adds its failures to the ones of the login", async () => {
			await failLogins(LOGIN_FAILURE_LIMIT - 1);
			const last = await attempt(WRONG_PASSWORD);

			const response = await attempt(TEST_PASSWORD);

			expect(last.status).toBe(400);
			expect(response.status).toBe(429);
		});
	});

	describe("PATCH /users/:id/password", () => {
		const body = { password: NEW_PASSWORD };
		const pathOf = ({ id }: Account) => `/users/${id}/password`;

		test("replaces the other person's password and ends their refresh token", async () => {
			const response = await patch(t, { path: pathOf(user), by: admin, body });

			expect(response.status).toBe(204);
			expect(response.text).toBe("");
			expect(await statusOfRefresh(t, user)).toBe(401);
			expect(await statusOfLogin(t, "user@example.com", TEST_PASSWORD)).toBe(
				401,
			);
			expect(await statusOfLogin(t, "user@example.com", NEW_PASSWORD)).toBe(
				200,
			);
		});

		test("leaves the admin's own session and password alone", async () => {
			const before = await stored(t, admin);

			await patch(t, { path: pathOf(user), by: admin, body }).expect(204);

			expect(await stored(t, admin)).toEqual(before);
			expect(await statusOfRefresh(t, admin)).toBe(200);
		});

		test("answers 403 and changes nothing when admins send their own id", async () => {
			const before = await stored(t, admin);

			const response = await patch(t, { path: pathOf(admin), by: admin, body });

			expect(response.status).toBe(403);
			expect(response.body.message).toBe(
				"Change your own password with PATCH /users/me/password",
			);
			expect(await stored(t, admin)).toEqual(before);
		});

		test.each([
			{ whose: "their own", target: () => user },
			{ whose: "another user's", target: () => other },
			{ whose: "an admin's", target: () => admin },
		])(
			"answers 403 and changes nothing when a user sets $whose password",
			async ({ target }) => {
				const before = await stored(t, target());

				const response = await patch(t, {
					path: pathOf(target()),
					by: user,
					body,
				});

				expect(response.status).toBe(403);
				expect(await stored(t, target())).toEqual(before);
			},
		);

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().patch(pathOf(user)).send(body);

			expect(response.status).toBe(401);
		});

		test("answers 401 when the admin was deleted", async () => {
			await softDelete(admin);

			const response = await patch(t, { path: pathOf(user), by: admin, body });

			expect(response.status).toBe(401);
			expect(await statusOfLogin(t, "user@example.com", TEST_PASSWORD)).toBe(
				200,
			);
		});

		test("answers 404 when the user was deleted or never existed", async () => {
			await softDelete(user);

			const deleted = await patch(t, { path: pathOf(user), by: admin, body });
			const missing = await patch(t, {
				path: "/users/missing/password",
				by: admin,
				body,
			});

			expect(deleted.status).toBe(404);
			expect(missing.status).toBe(404);
		});

		test.each([
			{
				problem: "the password is too short",
				invalid: { password: "short" },
				field: "password",
			},
			{
				problem: "the password isn't a string",
				invalid: { password: 12345678 },
				field: "password",
			},
			{
				problem: "the password is missing",
				invalid: {},
				field: "password",
			},
			{
				problem: "an unknown field is sent",
				invalid: { ...body, currentPassword: TEST_PASSWORD },
				field: "currentPassword",
			},
		])("answers 400 when $problem", async ({ invalid, field }) => {
			const response = await patch(t, {
				path: pathOf(user),
				by: admin,
				body: invalid,
			});

			expect(response.status).toBe(400);
			expect(Object.keys(response.body.details.fields)).toEqual([field]);
		});
	});

	describe("PATCH /users/:id/email", () => {
		const body = { email: "renamed@example.com" };
		const pathOf = ({ id }: Account) => `/users/${id}/email`;

		test("moves the other person's login to the new email when an admin sends it", async () => {
			const response = await patch(t, { path: pathOf(user), by: admin, body });

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: user.id,
				email: "renamed@example.com",
				role: "USER",
			});
			expect(JSON.stringify(response.body)).not.toMatch(
				/password|argon2|refreshToken/i,
			);
			expect(await statusOfLogin(t, "user@example.com", TEST_PASSWORD)).toBe(
				401,
			);
			expect(await statusOfLogin(t, "renamed@example.com", TEST_PASSWORD)).toBe(
				200,
			);
		});

		test("keeps the other person's session open", async () => {
			await patch(t, { path: pathOf(user), by: admin, body }).expect(200);

			expect(await statusOfRefresh(t, user)).toBe(200);
		});

		test("saves the email without outer spaces and in lower case", async () => {
			const response = await patch(t, {
				path: pathOf(user),
				by: admin,
				body: { email: "  Renamed@Example.COM " },
			});

			expect(response.status).toBe(200);
			expect(response.body.email).toBe("renamed@example.com");
			expect((await stored(t, user)).email).toBe("renamed@example.com");
		});

		test.each(["other@example.com", " OTHER@example.com "])(
			"answers 409 and keeps the email when %j is taken",
			async (email) => {
				const response = await patch(t, {
					path: pathOf(user),
					by: admin,
					body: { email },
				});

				expect(response.status).toBe(409);
				expect(response.body).toEqual({
					statusCode: 409,
					code: "CONFLICT",
					message: "This email is already in use",
					details: { field: "email" },
				});
				expect((await stored(t, user)).email).toBe("user@example.com");
			},
		);

		test("answers 403 and changes nothing when admins send their own id", async () => {
			const before = await stored(t, admin);

			const response = await patch(t, { path: pathOf(admin), by: admin, body });

			expect(response.status).toBe(403);
			expect(response.body.message).toBe(
				"Change your own email with PATCH /users/me/email",
			);
			expect(await stored(t, admin)).toEqual(before);
		});

		test.each([
			{ whose: "their own", target: () => user },
			{ whose: "another user's", target: () => other },
			{ whose: "an admin's", target: () => admin },
		])(
			"answers 403 and changes nothing when a user sets $whose email",
			async ({ target }) => {
				const before = await stored(t, target());

				const response = await patch(t, {
					path: pathOf(target()),
					by: user,
					body,
				});

				expect(response.status).toBe(403);
				expect(await stored(t, target())).toEqual(before);
			},
		);

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().patch(pathOf(user)).send(body);

			expect(response.status).toBe(401);
		});

		test("answers 401 when the admin was deleted", async () => {
			await softDelete(admin);

			const response = await patch(t, { path: pathOf(user), by: admin, body });

			expect(response.status).toBe(401);
			expect((await stored(t, user)).email).toBe("user@example.com");
		});

		test("answers 404 when the user was deleted or never existed", async () => {
			await softDelete(user);

			const deleted = await patch(t, { path: pathOf(user), by: admin, body });
			const missing = await patch(t, {
				path: "/users/missing/email",
				by: admin,
				body,
			});

			expect(deleted.status).toBe(404);
			expect(deleted.body.message).toBe("User not found");
			expect(missing.status).toBe(404);
			expect(missing.body.message).toBe("User not found");
			expect((await stored(t, user)).email).toBe("user@example.com");
		});

		test.each([
			{
				problem: "the email domain has no dot",
				invalid: { email: "renamed@example" },
				field: "email",
			},
			{
				problem: "the email isn't a string",
				invalid: { email: 12345678 },
				field: "email",
			},
			{ problem: "the email is missing", invalid: {}, field: "email" },
			{
				problem: "an unknown field is sent",
				invalid: { ...body, currentPassword: TEST_PASSWORD },
				field: "currentPassword",
			},
		])("answers 400 when $problem", async ({ invalid, field }) => {
			const response = await patch(t, {
				path: pathOf(user),
				by: admin,
				body: invalid,
			});

			expect(response.status).toBe(400);
			expect(Object.keys(response.body.details.fields)).toEqual([field]);
		});
	});

	describe("a session opened during a change", () => {
		const sessions = [
			{
				session: "a login",
				open: () =>
					t
						.api()
						.post("/auth/login")
						.send({ email: "user@example.com", password: TEST_PASSWORD }),
			},
			{
				session: "a refresh",
				open: () =>
					t
						.api()
						.post("/auth/refresh")
						.auth(user.refreshToken, { type: "bearer" }),
			},
		];
		const changes = [
			{
				event: "the user changes the password",
				change: () =>
					patch(t, {
						path: "/users/me/password",
						by: user,
						body: { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD },
					}),
			},
			{
				event: "an admin sets the password",
				change: () =>
					patch(t, {
						path: `/users/${user.id}/password`,
						by: admin,
						body: { password: NEW_PASSWORD },
					}),
			},
			{
				event: "the account is deleted",
				change: () =>
					t
						.api()
						.delete(`/users/${user.id}`)
						.auth(admin.accessToken, { type: "bearer" }),
			},
		];

		test.each(
			sessions.flatMap((session) =>
				changes.map((change) => ({ ...session, ...change })),
			),
		)(
			"refuses $session with a 401 when $event after its check",
			async ({ open, change }) => {
				const [changed, opened] = await saveInBetween(t, {
					account: user,
					first: change,
					second: open,
				});

				expect(changed.status).toBe(204);
				expect(opened.status).toBe(401);
				expect((await stored(t, user)).refreshToken).toBeNull();
			},
		);
	});
});

describe("User credentials limit per address", () => {
	const LIMIT = 3;
	let t: TestApp;

	beforeAll(async () => {
		t = await createLimitedTestApp(LIMIT);
	});
	beforeEach(() => reset(t));
	afterAll(() => t.close());

	test.each(OWN_ROUTES)(
		"blocks the logins of every account when PATCH $path fails too often",
		async ({ path, change }) => {
			const user = await signInFully(t, { email: "user@example.com" });
			await createUser(t.prisma, { email: "other@example.com" });
			for (let i = 0; i < LIMIT; i++) {
				const body = { currentPassword: WRONG_PASSWORD, ...change };
				await patch(t, { path, by: user, body }).expect(400);
			}

			const status = await statusOfLogin(t, "other@example.com", TEST_PASSWORD);

			expect(status).toBe(429);
		},
	);
});
