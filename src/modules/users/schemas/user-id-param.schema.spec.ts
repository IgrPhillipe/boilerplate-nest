import { describe, expect, test } from "vitest";

import { userIdParamSchema } from "./user-id-param.schema";

// A matched route always gives `:id` as a non-empty string, so these cases
// can't be sent over HTTP: they are checked on the schema itself.
describe("userIdParamSchema", () => {
	test("accepts an id when it is the only param", () => {
		const result = userIdParamSchema.safeParse({ id: "user-1" });

		expect(result.data).toEqual({ id: "user-1" });
	});

	test.each([
		{
			problem: "an unknown param is sent",
			params: { id: "user-1", role: "ADMIN" },
		},
		{ problem: "the id isn't a string", params: { id: 1 } },
		{ problem: "the id is empty", params: { id: "" } },
		{ problem: "the id is missing", params: {} },
	])("rejects the params when $problem", ({ params }) => {
		const result = userIdParamSchema.safeParse(params);

		expect(result.success).toBe(false);
	});
});
