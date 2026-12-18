import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { createTestApp, type TestApp } from "./app";

describe("Health", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	afterAll(() => t.close());

	describe("GET /health", () => {
		test("answers ok when no token is sent, because the route is public", async () => {
			const response = await t.api().get("/health");

			expect(response.status).toBe(200);
			expect(response.body).toEqual({ status: "ok" });
		});
	});
});
