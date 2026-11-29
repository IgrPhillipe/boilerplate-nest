import request from "supertest";

import {
	createTestApp,
	createUser,
	login,
	PASSWORD,
	resetDatabase,
	type TestApp,
} from "./support/app";

describe("auth (e2e)", () => {
	let t: TestApp;
	const api = () => request(t.app.getHttpServer());

	beforeAll(async () => {
		t = await createTestApp();
	});
	beforeEach(async () => {
		await resetDatabase(t.prisma);
		await createUser(t.prisma, { email: "ada@example.com" });
	});
	afterAll(() => t.close());

	describe("POST /auth/login", () => {
		it("returns an access and a refresh token", async () => {
			const tokens = await login(t.app, "ada@example.com");

			expect(tokens.accessToken).toEqual(expect.any(String));
			expect(tokens.refreshToken).toEqual(expect.any(String));
		});

		it("rejects a wrong password and an unknown email the same way", async () => {
			const wrong = await api()
				.post("/auth/login")
				.send({ email: "ada@example.com", password: "wrong-password" })
				.expect(401);
			const unknown = await api()
				.post("/auth/login")
				.send({ email: "nobody@example.com", password: PASSWORD })
				.expect(401);

			expect(unknown.body).toEqual(wrong.body);
		});

		it("validates the body", async () => {
			await api().post("/auth/login").send({ email: "nope" }).expect(400);
		});
	});

	describe("POST /auth/refresh", () => {
		it("rotates the pair and rejects the old refresh token", async () => {
			const first = await login(t.app, "ada@example.com");

			const rotated = await api()
				.post("/auth/refresh")
				.auth(first.refreshToken, { type: "bearer" })
				.expect(200);

			expect(rotated.body.refreshToken).not.toBe(first.refreshToken);
			await api()
				.post("/auth/refresh")
				.auth(first.refreshToken, { type: "bearer" })
				.expect(401);
		});

		it("rejects an access token", async () => {
			const { accessToken } = await login(t.app, "ada@example.com");

			await api()
				.post("/auth/refresh")
				.auth(accessToken, { type: "bearer" })
				.expect(401);
		});
	});

	describe("POST /auth/logout", () => {
		it("invalidates the refresh token", async () => {
			const tokens = await login(t.app, "ada@example.com");

			await api()
				.post("/auth/logout")
				.auth(tokens.accessToken, { type: "bearer" })
				.expect(204);
			await api()
				.post("/auth/refresh")
				.auth(tokens.refreshToken, { type: "bearer" })
				.expect(401);
		});
	});

	describe("global JWT guard", () => {
		it("rejects requests without a token", async () => {
			await api().get("/users").expect(401);
		});

		it("rejects a refresh token used as an access token", async () => {
			const { refreshToken } = await login(t.app, "ada@example.com");

			await api()
				.get("/users")
				.auth(refreshToken, { type: "bearer" })
				.expect(401);
		});

		it("rejects the token of a user deleted after login", async () => {
			const { accessToken } = await login(t.app, "ada@example.com");
			await t.prisma.user.updateMany({ data: { deletedAt: new Date() } });

			await api()
				.get("/users")
				.auth(accessToken, { type: "bearer" })
				.expect(401);
		});
	});
});
