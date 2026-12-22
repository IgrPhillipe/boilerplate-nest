import {
	type ArgumentMetadata,
	StandardSchemaValidationPipe,
} from "@nestjs/common";
import type { z } from "zod";

import { validateForFieldIssues } from "@/common/errors";

import { validationExceptionFactory } from "./validation-exception.factory";

/** The arguments that carry client input, which a schema has to check. */
const VALIDATED_TYPES = new Set<ArgumentMetadata["type"]>([
	"body",
	"query",
	"param",
]);

/**
 * The global pipe. It validates each `@Body`, `@Query` and `@Param` against the
 * schema given to its decorator (`@Body({ schema })`), and answers 400 with
 * `validationExceptionFactory` when the input doesn't match. One without a
 * schema fails the request with a 500 instead of reaching the handler
 * unchecked; `findUnvalidatedParams` catches it before that, in the tests.
 */
export class SchemaValidationPipe extends StandardSchemaValidationPipe {
	constructor() {
		super({ exceptionFactory: validationExceptionFactory });
	}

	override async transform<T>(
		value: T,
		metadata: ArgumentMetadata,
	): Promise<T> {
		if (VALIDATED_TYPES.has(metadata.type) && !metadata.schema) {
			const name = metadata.data ? ` "${String(metadata.data)}"` : "";
			throw new Error(
				`The ${metadata.type}${name} has no schema: pass one to its decorator, e.g. @Body({ schema })`,
			);
		}

		return super.transform(value, metadata);
	}

	/** Keeps what the field codes need and Zod's Standard Schema result drops. */
	protected override validate<T = unknown>(
		...[value, schema, options]: Parameters<
			StandardSchemaValidationPipe["validate"]
		>
	) {
		return "_zod" in schema
			? validateForFieldIssues(schema as unknown as z.core.$ZodType<T>, value)
			: super.validate<T>(value, schema, options);
	}
}
