import { type ArgumentMetadata } from "@nestjs/common";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { DomainException } from "@/common/errors";

import { SchemaValidationPipe } from "./schema-validation.pipe";

const querySchema = z.strictObject({
	page: z.coerce.number().int().min(1).default(1),
	search: z.string().optional(),
});

const metadata = (
	overrides: Partial<ArgumentMetadata> = {},
): ArgumentMetadata => ({ type: "query", schema: querySchema, ...overrides });

describe("SchemaValidationPipe", () => {
	const pipe = new SchemaValidationPipe();

	test("returns the parsed value, with coerced numbers and defaults, when the input matches", async () => {
		const value = await pipe.transform({ page: "3" }, metadata());

		expect(value).toEqual({ page: 3 });
	});

	test("answers 400 with the errors of each field when the input doesn't match", async () => {
		const error = await pipe
			.transform({ page: "first", sort: "name" }, metadata())
			.catch((thrown: unknown) => thrown);

		expect(error).toBeInstanceOf(DomainException);
		expect((error as DomainException).details).toEqual({
			fields: {
				page: ["Invalid input: expected number, received NaN"],
				sort: ["Unrecognized key"],
			},
			issues: {
				page: [{ code: "isInt" }],
				sort: [{ code: "whitelistValidation" }],
			},
		});
	});

	test("validates a Standard Schema that isn't Zod's", async () => {
		const schema: ArgumentMetadata["schema"] = {
			"~standard": {
				version: 1,
				vendor: "other",
				validate: () => ({ issues: [{ message: "No", path: ["page"] }] }),
			},
		};

		const error = await pipe
			.transform({}, metadata({ schema }))
			.catch((thrown: unknown) => thrown);

		expect((error as DomainException).details).toMatchObject({
			fields: { page: ["No"] },
		});
	});

	test.each(["body", "query", "param"] as const)(
		"refuses a %s that has no schema",
		async (type) => {
			const transform = pipe.transform(
				{ page: "3" },
				metadata({ type, schema: undefined }),
			);

			await expect(transform).rejects.toThrow(`The ${type} has no schema`);
		},
	);

	test("names the field when a single @Param has no schema", async () => {
		const transform = pipe.transform(
			"user-1",
			metadata({ type: "param", data: "id", schema: undefined }),
		);

		await expect(transform).rejects.toThrow('The param "id" has no schema');
	});

	test("passes a custom decorator's value through when it has no schema", async () => {
		const user = { userId: "user-1" };

		const value = await pipe.transform(
			user,
			metadata({ type: "custom", schema: undefined }),
		);

		expect(value).toBe(user);
	});
});
