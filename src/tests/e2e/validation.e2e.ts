import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { AppController } from "@/app.controller";
import {
	findUnserializedHandlers,
	findUnvalidatedParams,
} from "@/common/pipes";
import { AuthController } from "@/modules/auth/auth.controller";
import { UsersController } from "@/modules/users/users.controller";

import { createTestApp, listControllers, type TestApp } from "./app";

describe("Validation", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	afterAll(() => t.close());

	test("leaves no body, query or param of any route without a schema", () => {
		const controllers = listControllers(t);

		const unvalidated = findUnvalidatedParams(controllers);

		expect(controllers).toEqual(
			expect.arrayContaining([AppController, AuthController, UsersController]),
		);
		expect(unvalidated).toEqual([]);
	});

	test("leaves no route that sends a body without a response schema", () => {
		const unserialized = findUnserializedHandlers(listControllers(t));

		expect(unserialized).toEqual([]);
	});

	test("answers 400 with the field and problem of each error when the input is invalid", async () => {
		const response = await t
			.api()
			.post("/auth/login")
			.send({ email: 42, password: 12345678, role: "ADMIN" });

		expect(response.status).toBe(400);
		expect(response.body).toEqual({
			statusCode: 400,
			code: "VALIDATION_ERROR",
			message: "Validation failed",
			details: {
				fields: {
					email: ["Invalid input: expected string, received number"],
					password: ["Invalid input: expected string, received number"],
					role: ["Unrecognized key"],
				},
				issues: {
					email: [{ code: "isString" }],
					password: [{ code: "isString" }],
					role: [{ code: "whitelistValidation" }],
				},
			},
		});
	});

	test("answers 400 when the body isn't a JSON object", async () => {
		const response = await t
			.api()
			.post("/auth/login")
			.send([{ email: "user@example.com" }]);

		expect(response.status).toBe(400);
		expect(response.body.details).toEqual({
			fields: { "": ["Invalid input: expected object, received array"] },
			issues: { "": [{ code: "nestedValidation" }] },
		});
	});
});
