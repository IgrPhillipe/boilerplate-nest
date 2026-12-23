import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "vitest";

import { TEST_PASSWORD } from "@/tests/fixtures/users";

import { createTestApp, login, reset, signIn, type TestApp } from "./app";

const NEW_PASSWORD = "Fixture-password-2";

describe("Users", () => {
	let t: TestApp;
	let admin: { id: string; token: string };
	let user: { id: string; token: string };

	type Method = "get" | "post" | "put" | "patch" | "delete";
	const send = (
		method: Method,
		path: string,
		{ token }: { token: string },
		body?: object,
	) => t.api()[method](path).auth(token, { type: "bearer" }).send(body);

	const findUser = (id: string) => t.prisma.user.findUnique({ where: { id } });

	beforeAll(async () => {
		t = await createTestApp();
	});
	beforeEach(async () => {
		await reset(t);
		admin = await signIn(t, { email: "admin@example.com", role: "ADMIN" });
		user = await signIn(t, { email: "user@example.com" });
	});
	afterAll(() => t.close());

	test("answers 401 when no token is sent", async () => {
		const response = await t.api().get("/users/me");

		expect(response.status).toBe(401);
	});

	test("answers 403 when a user calls a route for admins", async () => {
		const response = await send("get", "/users", user);

		expect(response.status).toBe(403);
	});

	test.each(["get", "put", "delete"] as const)(
		"answers 403 when a user sends %s to another account",
		async (method) => {
			const response = await send(method, `/users/${admin.id}`, user, {});

			expect(response.status).toBe(403);
			expect(await findUser(admin.id)).not.toBeNull();
		},
	);

	test("sends users without their password and refresh token", async () => {
		const own = await send("get", "/users/me", user);
		const page = await send("get", "/users?search=USER@", admin);

		expect(own.body).toEqual({
			id: user.id,
			email: "user@example.com",
			name: null,
			role: "USER",
			createdAt: expect.any(String),
			updatedAt: expect.any(String),
		});
		expect(page.body).toEqual({ data: [own.body], total: 1 });
	});

	test("creates a user with a normalized email and a hashed password", async () => {
		const response = await send("post", "/users", admin, {
			email: " New@Example.com ",
			password: NEW_PASSWORD,
		});

		const row = await findUser(response.body.id);
		expect(response.status).toBe(201);
		expect(response.body).not.toHaveProperty("password");
		expect(row).toMatchObject({
			email: "new@example.com",
			password: expect.stringMatching(/^\$argon2/),
			role: "USER",
		});
	});

	test("answers 409 when the email is taken, whatever its case", async () => {
		const response = await send("post", "/users", admin, {
			email: "USER@example.com",
			password: NEW_PASSWORD,
		});

		expect(response.status).toBe(409);
		expect(response.body.details).toEqual({ field: "email" });
	});

	test("changes the name when users edit their own account", async () => {
		const response = await send("put", `/users/${user.id}`, user, {
			name: "New name",
		});

		expect(response.status).toBe(200);
		expect(await findUser(user.id)).toMatchObject({ name: "New name" });
	});

	test.each([
		{ role: "ADMIN" },
		{ role: "USER" },
		{ email: "renamed@example.com" },
		{ email: "user@example.com" },
	])("answers 403 when a user sends %j, changed or not", async (body) => {
		const response = await send("put", `/users/${user.id}`, user, body);

		expect(response.status).toBe(403);
		expect(await findUser(user.id)).toMatchObject({
			role: "USER",
			email: "user@example.com",
		});
	});

	test("changes the role and the email when an admin sends them", async () => {
		const response = await send("put", `/users/${user.id}`, admin, {
			role: "ADMIN",
			email: "Renamed@example.com",
		});

		expect(response.status).toBe(200);
		expect(await findUser(user.id)).toMatchObject({
			role: "ADMIN",
			email: "renamed@example.com",
		});
	});

	test("keeps the password when the current one is wrong", async () => {
		const response = await send("patch", "/users/me/password", user, {
			currentPassword: "Wrong-password-1",
			newPassword: NEW_PASSWORD,
		});

		expect(response.status).toBe(400);
		expect(response.body.code).toBe("INVALID_CREDENTIALS");
		await login(t, "user@example.com", TEST_PASSWORD);
	});

	test.each([
		{
			who: "the user",
			change: () =>
				send("patch", "/users/me/password", user, {
					currentPassword: TEST_PASSWORD,
					newPassword: NEW_PASSWORD,
				}),
		},
		{
			who: "an admin",
			change: () =>
				send("patch", `/users/${user.id}/password`, admin, {
					password: NEW_PASSWORD,
				}),
		},
	])("ends the session when $who changes the password", async ({ change }) => {
		const response = await change();

		expect(response.status).toBe(204);
		expect(await findUser(user.id)).toMatchObject({ refreshToken: null });
		await login(t, "user@example.com", NEW_PASSWORD);
	});

	test("answers 403 when admins reset their own password", async () => {
		const response = await send("patch", `/users/${admin.id}/password`, admin, {
			password: NEW_PASSWORD,
		});

		expect(response.status).toBe(403);
	});

	test("deletes the row and refuses the access token when users delete their account", async () => {
		const deleted = await send("delete", `/users/${user.id}`, user);
		const read = await send("get", "/users/me", user);

		expect(deleted.status).toBe(204);
		expect(await findUser(user.id)).toBeNull();
		expect(read.status).toBe(401);
	});
});
