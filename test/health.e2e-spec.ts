import request from "supertest";

import { createTestApp, type TestApp } from "./support/app";

describe("GET /health (e2e)", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	afterAll(() => t.close());

	it("is public and reports ok", async () => {
		await request(t.app.getHttpServer())
			.get("/health")
			.expect(200)
			.expect({ status: "ok" });
	});
});
