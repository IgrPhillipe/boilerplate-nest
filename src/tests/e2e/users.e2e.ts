import { NOW } from "@tests/fixtures/clock";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "vitest";

import { createTestApp, login, reset, signIn, type TestApp } from "./app";

type SignedIn = { id: string; token: string };

/** What a response never carries: the password, its hash or a refresh token. */
const SECRETS = /password|argon2|refreshToken/i;
const NEW_USER = { email: "new@example.com", password: "Fixture-password-2" };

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

	describe("GET /users", () => {
		test("returns a page of users without their secrets", async () => {
			const response = await t
				.api()
				.get("/users?limit=2")
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(200);
			expect(response.body.total).toBe(3);
			expect(response.body.data).toHaveLength(2);
			expect(Object.keys(response.body.data[0]).sort()).toEqual(
				["createdAt", "email", "id", "name", "role", "updatedAt"].sort(),
			);
			expect(JSON.stringify(response.body)).not.toMatch(SECRETS);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().get("/users");

			expect(response.status).toBe(401);
		});

		test("answers 400 when the page size is over 100", async () => {
			const response = await t
				.api()
				.get("/users?limit=101")
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(400);
		});
	});

	describe("GET /users/:id", () => {
		test("returns the user when the id exists", async () => {
			const response = await t
				.api()
				.get(`/users/${other.id}`)
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(200);
			expect(response.body).toMatchObject({
				id: other.id,
				email: "other@example.com",
			});
			expect(JSON.stringify(response.body)).not.toMatch(SECRETS);
		});

		test("answers 401 when no token is sent", async () => {
			const response = await t.api().get(`/users/${other.id}`);

			expect(response.status).toBe(401);
		});

		test("answers 404 when the id doesn't exist", async () => {
			const response = await t
				.api()
				.get("/users/missing")
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(404);
		});

		test("answers 404 when the user was deleted", async () => {
			await t
				.api()
				.delete(`/users/${other.id}`)
				.auth(other.token, { type: "bearer" });

			const response = await t
				.api()
				.get(`/users/${other.id}`)
				.auth(user.token, { type: "bearer" });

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

		test("answers 409 when the email is taken", async () => {
			const response = await t
				.api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send({ ...NEW_USER, email: "user@example.com" });

			expect(response.status).toBe(409);
		});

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

		test("answers 409 when the new email is taken", async () => {
			const response = await t
				.api()
				.put(`/users/${user.id}`)
				.auth(user.token, { type: "bearer" })
				.send({ email: "other@example.com" });

			expect(response.status).toBe(409);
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
