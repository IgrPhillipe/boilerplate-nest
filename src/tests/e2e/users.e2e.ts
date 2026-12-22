import { JwtService } from "@nestjs/jwt";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "vitest";

import { UsersService } from "@/modules/users/users.service";
import { NOW } from "@/tests/fixtures/clock";
import { buildUserRecord, createUser } from "@/tests/fixtures/users";

import { createTestApp, login, reset, signIn, type TestApp } from "./app";

type SignedIn = { id: string; token: string };

/** What a response never carries: the password, its hash or a refresh token. */
const SECRETS = /password|argon2|refreshToken/i;
const NEW_USER = { email: "new@example.com", password: "Fixture-password-2" };
const USER_FIELDS = ["createdAt", "email", "id", "name", "role", "updatedAt"];

describe("Users", () => {
	let t: TestApp;
	let admin: SignedIn;
	let user: SignedIn;
	let other: SignedIn;

	beforeAll(async () => {
		t = await createTestApp();
	});
	beforeEach(async () => {
		await reset(t);
		admin = await signIn(t, { email: "admin@example.com", role: "ADMIN" });
		user = await signIn(t, { email: "user@example.com" });
		other = await signIn(t, { email: "other@example.com" });
	});
	afterAll(() => t.close());

	/** Deletes the row alone, so a token signed before stays valid. */
	const softDelete = (id: string) =>
		t.prisma.user.update({ where: { id }, data: { deletedAt: NOW } });

	describe("GET /users", () => {
		test("returns a page of users without their secrets", async () => {
			const response = await t
				.api()
				.get("/users?limit=2")
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(200);
			expect(response.body.total).toBe(3);
			expect(response.body.data).toHaveLength(2);
			expect(Object.keys(response.body.data[0]).sort()).toEqual(USER_FIELDS);
			expect(JSON.stringify(response.body)).not.toMatch(SECRETS);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().get("/users");

			expect(response.status).toBe(401);
		});

		test("answers 403 when the caller isn't an admin", async () => {
			const response = await t
				.api()
				.get("/users")
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(403);
			expect(response.body).not.toHaveProperty("data");
		});

		test("answers 400 when the page size is over 100", async () => {
			const response = await t
				.api()
				.get("/users?limit=101")
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(400);
		});

		test.each([
			{
				problem: "an unknown query parameter is sent",
				query: "?role=ADMIN",
				field: "role",
				error: "Unrecognized key",
			},
			{
				problem: "the page isn't a number",
				query: "?page=first",
				field: "page",
				error: "Invalid input: expected number, received NaN",
			},
		])("answers 400 when $problem", async ({ query, field, error }) => {
			const response = await t
				.api()
				.get(`/users${query}`)
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(400);
			expect(response.body.details.fields).toEqual({ [field]: [error] });
		});

		test("answers 400 when the search has a control character", async () => {
			const response = await t
				.api()
				.get("/users")
				.query({ search: "user\u0000" })
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(400);
			expect(response.body.details.fields).toEqual({
				search: ["Control characters are not allowed"],
			});
		});

		test("returns the first page of up to 10 users when page and limit are missing", async () => {
			const response = await t
				.api()
				.get("/users")
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(200);
			expect(response.body.data).toHaveLength(3);
		});

		test("reads page and limit from the query string as numbers", async () => {
			const response = await t
				.api()
				.get("/users?page=2&limit=2")
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({ total: 3 });
			expect(response.body.data).toHaveLength(1);
		});
	});

	describe("GET /users/me", () => {
		test.each([
			{ role: "USER", caller: () => user, email: "user@example.com" },
			{ role: "ADMIN", caller: () => admin, email: "admin@example.com" },
		])(
			"returns the caller's own account when their role is $role",
			async ({ role, caller, email }) => {
				const response = await t
					.api()
					.get("/users/me")
					.auth(caller().token, { type: "bearer" });

				expect(response.status).toBe(200);
				expect(response.body).toMatchObject({ id: caller().id, email, role });
				expect(Object.keys(response.body).sort()).toEqual(USER_FIELDS);
			},
		);

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().get("/users/me");

			expect(response.status).toBe(401);
		});

		test("answers 401 when the caller was deleted", async () => {
			await softDelete(user.id);

			const response = await t
				.api()
				.get("/users/me")
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(401);
		});
	});

	describe("GET /users/:id", () => {
		test.each([
			{ who: "the caller owns the account", caller: () => user },
			{ who: "the caller is an admin", caller: () => admin },
		])("returns the user when $who", async ({ caller }) => {
			const response = await t
				.api()
				.get(`/users/${user.id}`)
				.auth(caller().token, { type: "bearer" });

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: user.id,
				email: "user@example.com",
			});
			expect(JSON.stringify(response.body)).not.toMatch(SECRETS);
		});

		test("answers the same 403 when a user reads another account, a deleted one or an unknown id", async () => {
			const read = (id: string) =>
				t.api().get(`/users/${id}`).auth(user.token, { type: "bearer" });
			const deleted = await createUser(t.prisma, { email: "gone@example.com" });
			await softDelete(deleted.id);

			const responses = [
				await read(other.id),
				await read(deleted.id),
				await read("missing"),
			];

			for (const response of responses) {
				expect(response.status).toBe(403);
				expect(response.body).toEqual({
					statusCode: 403,
					code: "FORBIDDEN",
					message: "You can only manage your own account",
				});
			}
		});

		test("sends the dates as ISO 8601 strings", async () => {
			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: other.id },
			});

			const response = await t
				.api()
				.get(`/users/${other.id}`)
				.auth(admin.token, { type: "bearer" });

			expect(response.body).toMatchObject({
				createdAt: row.createdAt.toISOString(),
				updatedAt: row.updatedAt.toISOString(),
			});
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().get(`/users/${other.id}`);

			expect(response.status).toBe(401);
		});

		test("answers 404 when the id doesn't exist", async () => {
			const response = await t
				.api()
				.get("/users/missing")
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(404);
		});

		test("answers 404 when the user was deleted", async () => {
			await softDelete(other.id);

			const response = await t
				.api()
				.get(`/users/${other.id}`)
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(404);
		});
	});

	describe("POST /users", () => {
		test("creates the user when an admin sends it", async () => {
			const response = await t
				.api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send(NEW_USER);

			expect(response.status).toBe(201);
			expect(response.body).toMatchObject({
				email: NEW_USER.email,
				role: "USER",
			});
			expect(JSON.stringify(response.body)).not.toMatch(SECRETS);
		});

		test("saves the user with a hashed password when an admin creates one", async () => {
			const response = await t
				.api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send(NEW_USER);

			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: response.body.id },
			});
			expect(row).toMatchObject({ email: NEW_USER.email, role: "USER" });
			expect(row.password).toMatch(/^\$argon2/);
			expect(row.password).not.toContain(NEW_USER.password);
			expect(JSON.stringify(response.body)).not.toContain(row.password);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().post("/users").send(NEW_USER);

			expect(response.status).toBe(401);
		});

		test("answers 403 when the caller isn't an admin", async () => {
			const response = await t
				.api()
				.post("/users")
				.auth(user.token, { type: "bearer" })
				.send(NEW_USER);

			expect(response.status).toBe(403);
		});

		test.each(["josé@example.com", "a!b@example.com"])(
			"creates the user when the email is %s",
			async (email) => {
				const response = await t
					.api()
					.post("/users")
					.auth(admin.token, { type: "bearer" })
					.send({ ...NEW_USER, email });

				expect(response.status).toBe(201);
				expect(response.body.email).toBe(email);
			},
		);

		test("saves the email without outer spaces and in lower case", async () => {
			const response = await t
				.api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send({ ...NEW_USER, email: "  Mixed.Case@Example.COM " });

			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: response.body.id },
			});
			expect(response.status).toBe(201);
			expect(response.body.email).toBe("mixed.case@example.com");
			expect(row.email).toBe("mixed.case@example.com");
		});

		test("creates one user when two requests at once differ only in the case of the email", async () => {
			const create = (email: string) =>
				t
					.api()
					.post("/users")
					.auth(admin.token, { type: "bearer" })
					.send({ ...NEW_USER, email });

			const responses = await Promise.all([
				create("same@example.com"),
				create("SAME@Example.com"),
			]);

			const statuses = responses.map(({ status }) => status).sort();
			const refused = responses.find(({ status }) => status === 409);
			expect(statuses).toEqual([201, 409]);
			expect(refused?.body).toEqual({
				statusCode: 409,
				code: "CONFLICT",
				message: "This email is already in use",
				details: { field: "email" },
			});
			expect(
				await t.prisma.user.count({ where: { email: "same@example.com" } }),
			).toBe(1);
		});

		test("saves no name when the name is null", async () => {
			const response = await t
				.api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send({ ...NEW_USER, name: null });

			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: response.body.id },
			});
			expect(response.status).toBe(201);
			expect(row.name).toBeNull();
		});

		test("answers 409 when the email is taken", async () => {
			const response = await t
				.api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send({ ...NEW_USER, email: "user@example.com" });

			expect(response.status).toBe(409);
		});

		test.each([
			{
				problem: "an unknown field is sent",
				body: { ...NEW_USER, isAdmin: true },
				field: "isAdmin",
				error: "Unrecognized key",
			},
			{
				problem: "the password isn't a string",
				body: { ...NEW_USER, password: 12345678 },
				field: "password",
				error: "Invalid input: expected string, received number",
			},
			{
				problem: "the password is missing",
				body: { email: NEW_USER.email },
				field: "password",
				error: "Invalid input: expected string, received undefined",
			},
		])("answers 400 when $problem", async ({ body, field, error }) => {
			const response = await t
				.api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send(body);

			expect(response.status).toBe(400);
			expect(response.body.details.fields).toEqual({ [field]: [error] });
		});

		test.each([
			{
				problem: "the email has a control character",
				body: { ...NEW_USER, email: "new\u0000@example.com" },
				field: "email",
				error: "Control characters are not allowed",
			},
			{
				problem: "the email domain has no dot",
				body: { ...NEW_USER, email: "new@example" },
				field: "email",
				error: "Invalid email address",
			},
			{
				problem: "the name has a control character",
				body: { ...NEW_USER, name: "New\u0000User" },
				field: "name",
				error: "Control characters are not allowed",
			},
		])(
			"saves nothing and answers 400 when $problem",
			async ({ body, field, error }) => {
				const response = await t
					.api()
					.post("/users")
					.auth(admin.token, { type: "bearer" })
					.send(body);

				expect(response.status).toBe(400);
				expect(response.body.details.fields).toEqual({ [field]: [error] });
				expect(await t.prisma.user.count()).toBe(3);
			},
		);

		test("accepts the email of a deleted user", async () => {
			await t
				.api()
				.delete(`/users/${user.id}`)
				.auth(admin.token, { type: "bearer" });

			const response = await t
				.api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send({ ...NEW_USER, email: "user@example.com" });

			expect(response.status).toBe(201);
		});
	});

	describe("PUT /users/:id", () => {
		test("updates the user when they edit their own account", async () => {
			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ name: "Renamed User" });

			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: user.id },
			});
			expect(response.status).toBe(200);
			expect(response.body.name).toBe("Renamed User");
			expect(row.name).toBe("Renamed User");
			expect(JSON.stringify(response.body)).not.toMatch(SECRETS);
		});

		test("changes the role when an admin edits another user", async () => {
			const response = await t
				.api()
				.put(`/users/${other.id}`)
				.auth(admin.token, { type: "bearer" })
				.send({ role: "ADMIN" });

			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: other.id },
			});
			expect(response.status).toBe(200);
			expect(response.body.role).toBe("ADMIN");
			expect(row.role).toBe("ADMIN");
		});

		test("saves a new hash when the password changes", async () => {
			const before = await t.prisma.user.findUniqueOrThrow({
				where: { id: user.id },
			});

			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ password: "Fixture-password-3" });

			const after = await t.prisma.user.findUniqueOrThrow({
				where: { id: user.id },
			});
			expect(after.password).toMatch(/^\$argon2/);
			expect(after.password).not.toBe(before.password);
			expect(JSON.stringify(response.body)).not.toContain(after.password);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.send({ name: "Renamed User" });

			expect(response.status).toBe(401);
		});

		test("answers 403 when a user edits another user's account", async () => {
			const response = await t
				.api()
				.put(`/users/${other.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ name: "Renamed User" });

			expect(response.status).toBe(403);
		});

		test("answers 403 when a user changes an admin's password", async () => {
			const response = await t
				.api()
				.put(`/users/${admin.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ password: "Fixture-password-3" });

			expect(response.status).toBe(403);
		});

		test("answers 403 when a user makes themselves an admin", async () => {
			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ role: "ADMIN" });

			expect(response.status).toBe(403);
		});

		test("saves the new email without outer spaces and in lower case", async () => {
			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ email: " Renamed@Example.com " });

			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: user.id },
			});
			expect(response.status).toBe(200);
			expect(row.email).toBe("renamed@example.com");
		});

		test("answers 409 when the new email is taken in another case", async () => {
			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ email: "OTHER@example.com" });

			expect(response.status).toBe(409);
		});

		test("answers 409 when the new email is taken", async () => {
			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ email: "other@example.com" });

			expect(response.status).toBe(409);
		});

		test.each([
			{
				problem: "an unknown field is sent",
				body: { nickname: "Renamed" },
				field: "nickname",
				error: "Unrecognized key",
			},
			{
				problem: "the name isn't a string",
				body: { name: 42 },
				field: "name",
				error: "Invalid input: expected string, received number",
			},
		])("answers 400 when $problem", async ({ body, field, error }) => {
			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send(body);

			expect(response.status).toBe(400);
			expect(response.body.details.fields).toEqual({ [field]: [error] });
		});

		test.each([
			{
				problem: "the email has a control character",
				body: { email: "user\u0000@example.com" },
				field: "email",
				error: "Control characters are not allowed",
			},
			{
				problem: "the email domain has no dot",
				body: { email: "user@example" },
				field: "email",
				error: "Invalid email address",
			},
			{
				problem: "the name has a control character",
				body: { name: "Renamed\u0000User" },
				field: "name",
				error: "Control characters are not allowed",
			},
		])(
			"changes nothing and answers 400 when $problem",
			async ({ body, field, error }) => {
				const before = await t.prisma.user.findUniqueOrThrow({
					where: { id: user.id },
				});

				const response = await t
					.api()
					.put(`/users/${user.id}`)
					.auth(user.token, { type: "bearer" })
					.send(body);

				const after = await t.prisma.user.findUniqueOrThrow({
					where: { id: user.id },
				});
				expect(response.status).toBe(400);
				expect(response.body.details.fields).toEqual({ [field]: [error] });
				expect(after).toEqual(before);
			},
		);

		test("clears the name when it is sent as null", async () => {
			await t.prisma.user.update({
				where: { id: user.id },
				data: { name: "Named User" },
			});

			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ name: null });

			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: user.id },
			});
			expect(response.status).toBe(200);
			expect(response.body.name).toBeNull();
			expect(row.name).toBeNull();
		});

		test("keeps the account as it was when no field is sent", async () => {
			const before = await t.prisma.user.findUniqueOrThrow({
				where: { id: user.id },
			});

			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({});

			const after = await t.prisma.user.findUniqueOrThrow({
				where: { id: user.id },
			});
			expect(response.status).toBe(200);
			expect(after).toMatchObject({
				email: before.email,
				name: before.name,
				role: before.role,
				password: before.password,
			});
		});

		test("revokes existing refresh tokens when the password changes", async () => {
			const tokens = await login(t, "user@example.com");
			await t
				.api()
				.put(`/users/${user.id}`)
				.auth(tokens.accessToken, { type: "bearer" })
				.send({ password: "Fixture-password-3" });

			const response = await t
				.api()
				.post("/auth/refresh")
				.auth(tokens.refreshToken, { type: "bearer" });

			expect(response.status).toBe(401);
		});
	});

	describe("DELETE /users/:id", () => {
		test("deletes the account when a user deletes their own", async () => {
			const response = await t
				.api()
				.delete(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(204);
		});

		test("deletes another user's account when the caller is an admin", async () => {
			const response = await t
				.api()
				.delete(`/users/${other.id}`)
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(204);
		});

		test("keeps the row and sets deletedAt when a user is deleted", async () => {
			await t
				.api()
				.delete(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" });

			const row = await t.prisma.user.findUniqueOrThrow({
				where: { id: user.id },
			});
			expect(row.deletedAt).toBeInstanceOf(Date);
			expect(row.deletedAt?.getTime()).toBeGreaterThanOrEqual(NOW.getTime());
			expect(row.deletedAt?.getTime()).toBeLessThan(NOW.getTime() + 60_000);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().delete(`/users/${user.id}`);

			expect(response.status).toBe(401);
		});

		test("answers 403 when a user deletes another user's account", async () => {
			const response = await t
				.api()
				.delete(`/users/${other.id}`)
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(403);
		});

		test("answers 404 when the id doesn't exist", async () => {
			const response = await t
				.api()
				.delete("/users/missing")
				.auth(admin.token, { type: "bearer" });

			expect(response.status).toBe(404);
		});
	});
});

describe("Users responses", () => {
	/** A stored user, password hash and refresh token included. */
	const record = buildUserRecord({ role: "ADMIN" });
	let t: TestApp;
	let token: string;

	beforeAll(async () => {
		// A service that hands back the stored row, as a mapping bug would.
		t = await createTestApp({
			override: [
				{
					provide: UsersService,
					useValue: {
						findByIdForAuth: () => Promise.resolve(record),
						findOne: () => Promise.resolve(record),
						findAll: () => Promise.resolve({ data: [record], total: 1 }),
						changeOwnEmail: () => Promise.resolve(record),
					},
				},
			],
		});
		token = await t.app
			.get(JwtService, { strict: false })
			.signAsync({ sub: record.id, email: record.email, jti: "fixture" });
	});
	afterAll(() => t.close());

	test.each(["/users/me", `/users/${record.id}`])(
		"leave out the password and refresh token when GET %s returns a stored user",
		async (path) => {
			const response = await t.api().get(path).auth(token, { type: "bearer" });

			expect(response.status).toBe(200);
			expect(Object.keys(response.body).sort()).toEqual(USER_FIELDS);
			expect(JSON.stringify(response.body)).not.toMatch(SECRETS);
		},
	);

	test("leave out the password and refresh token when an email change returns a stored user", async () => {
		const response = await t
			.api()
			.patch("/users/me/email")
			.auth(token, { type: "bearer" })
			.send({ currentPassword: "any", email: record.email });

		expect(response.status).toBe(200);
		expect(Object.keys(response.body).sort()).toEqual(USER_FIELDS);
	});

	test("leave out the secrets of every user when a handler returns stored users in a page", async () => {
		const response = await t
			.api()
			.get("/users")
			.auth(token, { type: "bearer" });

		expect(response.status).toBe(200);
		expect(Object.keys(response.body.data[0]).sort()).toEqual(USER_FIELDS);
		expect(JSON.stringify(response.body)).not.toMatch(SECRETS);
	});
});
