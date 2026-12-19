import { describe, expect, test } from "vitest";

import { validationExceptionFactory } from "./validation-exception.factory";

const responseOf = (
	...issues: Parameters<typeof validationExceptionFactory>[0]
) => validationExceptionFactory(issues).getResponse();

describe("validationExceptionFactory", () => {
	test("answers the body of a 400 with one message per issue", () => {
		const response = responseOf(
			{ message: "Invalid email address", path: ["email"] },
			{
				message: "Too small: expected string to have >=8 characters",
				path: ["password"],
			},
		);

		expect(response).toEqual({
			statusCode: 400,
			error: "Bad Request",
			message: [
				"email: Invalid email address",
				"password: Too small: expected string to have >=8 characters",
			],
		});
	});

	test("joins the path of a nested field with dots, whatever form its segments take", () => {
		const response = responseOf({
			message: "Invalid input",
			path: [{ key: "items" }, 0, "name"],
		});

		expect(response).toMatchObject({
			message: ["items.0.name: Invalid input"],
		});
	});

	test.each([
		{ problem: "has no path", path: undefined },
		{ problem: "has an empty path", path: [] },
	])("keeps the message alone when the issue $problem", ({ path }) => {
		const response = responseOf({
			message: "Invalid input: expected object, received array",
			path,
		});

		expect(response).toMatchObject({
			message: ["Invalid input: expected object, received array"],
		});
	});

	test("gives each unknown field its own message when an object has several", () => {
		const issue = {
			code: "unrecognized_keys",
			keys: ["role", "isAdmin"],
			path: ["profile"],
			message: 'Unrecognized keys: "role", "isAdmin"',
		};

		const response = responseOf(issue);

		expect(response).toMatchObject({
			message: [
				"profile.role: Unrecognized key",
				"profile.isAdmin: Unrecognized key",
			],
		});
	});

	test("names only the key when the unknown field is at the top level", () => {
		const issue = {
			code: "unrecognized_keys",
			keys: ["extra"],
			path: [],
			message: 'Unrecognized key: "extra"',
		};

		const response = responseOf(issue);

		expect(response).toMatchObject({ message: ["extra: Unrecognized key"] });
	});
});
