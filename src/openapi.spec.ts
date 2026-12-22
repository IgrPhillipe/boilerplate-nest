import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, test } from "vitest";

type Operation = {
	operationId: string;
	responses: Record<string, { content?: unknown }>;
};

const document = JSON.parse(
	readFileSync(resolve(__dirname, "..", "openapi.json"), "utf8"),
) as {
	paths: Record<string, Record<string, Operation>>;
	components: { schemas: Record<string, unknown> };
};

const operations = Object.values(document.paths).flatMap((methods) =>
	Object.values(methods),
);

describe("openapi.json", () => {
	test("describes every error response with the envelope", () => {
		const responses = operations.flatMap(({ operationId, responses }) =>
			Object.entries(responses)
				.filter(([status]) => status === "default" || Number(status) >= 400)
				.map(([status, { content }]) => ({ operationId, status, content })),
		);

		expect(responses.length).toBeGreaterThan(operations.length);
		for (const response of responses) {
			expect(response).toHaveProperty(
				["content", "application/json", "schema", "$ref"],
				"#/components/schemas/ErrorResponseDto",
			);
		}
		expect(document.components.schemas.ErrorResponseDto).toMatchObject({
			required: ["statusCode", "code", "message"],
		});
	});

	test("has unique operation IDs", () => {
		const ids = operations.map(({ operationId }) => operationId);

		expect(new Set(ids).size).toBe(ids.length);
	});
});
