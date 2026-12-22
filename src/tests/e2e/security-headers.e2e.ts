import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { createTestApp, type TestApp } from "./app";

describe("Security headers", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	afterAll(() => t.close());

	test.each([
		["a success", "/health", 200],
		["an error", "/users", 401],
		["an unknown route", "/nowhere", 404],
	])("are on %s (GET %s)", async (_, path, status) => {
		const response = await t.api().get(path);

		expect(response.status).toBe(status);
		expect(response.headers).toMatchObject({
			"content-security-policy": expect.stringContaining("script-src 'self'"),
			"strict-transport-security": expect.any(String),
			"x-content-type-options": "nosniff",
			"x-frame-options": "SAMEORIGIN",
		});
		expect(response.headers).not.toHaveProperty("x-powered-by");
	});

	test("are on the 400 of a body that isn't JSON", async () => {
		const response = await t
			.api()
			.post("/auth/login")
			.type("application/json")
			.send("{");

		expect(response.status).toBe(400);
		expect(response.headers).toHaveProperty("x-content-type-options");
	});

	test("let Swagger UI load its own scripts over plain HTTP", async () => {
		const page = await t.api().get("/docs");

		const policy = page.headers["content-security-policy"];
		const scripts = [...page.text.matchAll(/<script([^>]*)>([^<]*)/g)];
		expect(policy).toContain("script-src 'self'");
		expect(policy).not.toContain("upgrade-insecure-requests");
		expect(scripts.length).toBeGreaterThan(0);
		for (const [, attributes, inline] of scripts) {
			expect(attributes).toMatch(/src="\.?\/(?!\/)/);
			expect(inline.trim()).toBe("");
		}
	});
});
