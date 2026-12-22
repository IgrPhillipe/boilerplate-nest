import { describe, expect, test } from "vitest";

import { validationExceptionFactory } from "./validation-exception.factory";

describe("validationExceptionFactory", () => {
	test("answers a 400 VALIDATION_ERROR with each field's messages and codes", () => {
		const exception = validationExceptionFactory([
			{ message: "Unrecognized key", path: ["email"] },
		]);

		expect(exception.getStatus()).toBe(400);
		expect(exception).toMatchObject({
			code: "VALIDATION_ERROR",
			message: "Validation failed",
			details: {
				fields: { email: ["Unrecognized key"] },
				issues: { email: [{ code: "invalid" }] },
			},
		});
	});
});
