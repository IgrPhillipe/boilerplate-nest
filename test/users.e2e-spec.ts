import request from "supertest";

import {
	createTestApp,
	createUser,
	login,
	resetDatabase,
	type TestApp,
} from "./support/app";

describe("users (e2e)", () => {
	let t: TestApp;
	let admin: { id: string; token: string };
	let ada: { id: string; token: string };
	let bob: { id: string; token: string };
	const api = () => request(t.app.getHttpServer());

	const signedIn = async (email: string, role?: "ADMIN") => {
		const user = await createUser(t.prisma, { email, role });
		const { accessToken } = await login(t.app, email);
		return { id: user.id, token: accessToken };
	};

	beforeAll(async () => {
		t = await createTestApp();
	});
	beforeEach(async () => {
		await resetDatabase(t.prisma);
		admin = await signedIn("admin@example.com", "ADMIN");
		ada = await signedIn("ada@example.com");
		bob = await signedIn("bob@example.com");
	});
	afterAll(() => t.close());

	describe("GET /users", () => {
		it("returns a { data, total } page without secrets", async () => {
			const { body } = await api()
				.get("/users?limit=2")
				.auth(ada.token, { type: "bearer" })
				.expect(200);

			expect(body.total).toBe(3);
			expect(body.data).toHaveLength(2);
			expect(Object.keys(body.data[0]).sort()).toEqual(
				["createdAt", "email", "id", "name", "role", "updatedAt"].sort(),
			);
		});

		it("caps limit at 100", async () => {
			await api()
				.get("/users?limit=101")
				.auth(ada.token, { type: "bearer" })
				.expect(400);
		});
	});

	describe("GET /users/:id", () => {
		it("answers 404 for an unknown id", async () => {
			await api()
				.get("/users/missing")
				.auth(ada.token, { type: "bearer" })
				.expect(404);
		});
	});

	describe("POST /users", () => {
		const body = { email: "new@example.com", password: "S3cret!password" };

		it("is admin-only", async () => {
			await api()
				.post("/users")
				.auth(ada.token, { type: "bearer" })
				.send(body)
				.expect(403);
			await api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send(body)
				.expect(201);
		});

		it("answers 409 when the email is taken", async () => {
			await api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send({ ...body, email: "ada@example.com" })
				.expect(409);
		});

		it("lets a soft-deleted user's email be used again", async () => {
			await api()
				.delete(`/users/${ada.id}`)
				.auth(admin.token, { type: "bearer" })
				.expect(204);

			await api()
				.post("/users")
				.auth(admin.token, { type: "bearer" })
				.send({ ...body, email: "ada@example.com" })
				.expect(201);
		});
	});

	describe("PUT /users/:id", () => {
		it("lets users update themselves", async () => {
			const { body } = await api()
				.put(`/users/${ada.id}`)
				.auth(ada.token, { type: "bearer" })
				.send({ name: "Ada Lovelace" })
				.expect(200);

			expect(body.name).toBe("Ada Lovelace");
		});

		it("forbids users from updating another user", async () => {
			await api()
				.put(`/users/${bob.id}`)
				.auth(ada.token, { type: "bearer" })
				.send({ name: "Hacked" })
				.expect(403);
		});

		it("forbids users from changing an admin's password", async () => {
			await api()
				.put(`/users/${admin.id}`)
				.auth(ada.token, { type: "bearer" })
				.send({ password: "Taken0ver!" })
				.expect(403);
			await login(t.app, "admin@example.com");
		});

		it("forbids users from making themselves admin", async () => {
			await api()
				.put(`/users/${ada.id}`)
				.auth(ada.token, { type: "bearer" })
				.send({ role: "ADMIN" })
				.expect(403);
		});

		it("lets admins update anyone, including roles", async () => {
			const { body } = await api()
				.put(`/users/${bob.id}`)
				.auth(admin.token, { type: "bearer" })
				.send({ role: "ADMIN" })
				.expect(200);

			expect(body.role).toBe("ADMIN");
		});

		it("answers 409 when changing to a taken email", async () => {
			await api()
				.put(`/users/${ada.id}`)
				.auth(ada.token, { type: "bearer" })
				.send({ email: "bob@example.com" })
				.expect(409);
		});

		it("signs out existing refresh tokens when the password changes", async () => {
			const tokens = await login(t.app, "ada@example.com");

			await api()
				.put(`/users/${ada.id}`)
				.auth(tokens.accessToken, { type: "bearer" })
				.send({ password: "N3w!password" })
				.expect(200);

			await api()
				.post("/auth/refresh")
				.auth(tokens.refreshToken, { type: "bearer" })
				.expect(401);
			await login(t.app, "ada@example.com", "N3w!password");
		});
	});

	describe("DELETE /users/:id", () => {
		it("forbids users from deleting another user", async () => {
			await api()
				.delete(`/users/${bob.id}`)
				.auth(ada.token, { type: "bearer" })
				.expect(403);
		});

		it("lets users delete themselves", async () => {
			await api()
				.delete(`/users/${ada.id}`)
				.auth(ada.token, { type: "bearer" })
				.expect(204);
			await api()
				.get(`/users/${ada.id}`)
				.auth(bob.token, { type: "bearer" })
				.expect(404);
		});
	});
});
