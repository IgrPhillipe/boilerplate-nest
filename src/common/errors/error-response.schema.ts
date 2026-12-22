import { z } from "zod";

import { ErrorCode } from "./error-code";

const fieldErrorsSchema = z.object({
	fields: z.record(z.string(), z.array(z.string())).meta({
		description: "Each invalid field's messages, by dotted path",
	}),
});

/** The body of every error response. It only describes it, in the OpenAPI document. */
export const errorResponseSchema = z.object({
	statusCode: z.int(),
	code: z.enum(ErrorCode),
	message: z.string(),
	details: z
		.union([fieldErrorsSchema, z.record(z.string(), z.unknown())])
		.optional()
		.meta({
			description:
				"Extra context. A VALIDATION_ERROR about fields carries `fields`.",
		}),
});

export type ErrorResponse = {
	statusCode: number;
	code: ErrorCode;
	message: string;
	details?: Record<string, unknown>;
};
