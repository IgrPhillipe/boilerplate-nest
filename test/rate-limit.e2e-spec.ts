import request from "supertest";

import type { TestApp } from "./support/app";

const LIMIT = 3;

describe("login rate limit (e2e)", () => {
	let t: TestApp;

	beforeAll(async () => {
		// Read when AppModule loads, so set it before importing the app.
		process.env.LOGIN_RATE_LIMIT = String(LIMIT);
		const { createTestApp } = await import("./support/app.js");
		t = await createTestApp();
	});
	afterAll(() => t.close());

	it(`answers 429 after ${LIMIT} attempts`, async () => {
		const attempt = () =>
			request(t.app.getHttpServer())
				.post("/auth/login")
				.send({ email: "nobody@example.com", password: "wrong-password" });

		for (let i = 0; i < LIMIT; i++) await attempt().expect(401);
		await attempt().expect(429);
	});

	it("does not limit other routes", async () => {
		for (let i = 0; i <= LIMIT; i++) {
			await request(t.app.getHttpServer()).get("/health").expect(200);
		}
	});
});
