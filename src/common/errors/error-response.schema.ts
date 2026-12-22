import { z } from "zod";

import { ErrorCode } from "./error-code";
import { FieldIssueCode } from "./field-issue-code";

const paramValue = z.union([z.string(), z.number()]);

const fieldIssueSchema = z.object({
	code: z.enum(FieldIssueCode),
	params: z
		.record(z.string(), z.union([paramValue, z.array(paramValue)]))
		.optional()
		.meta({
			description: "The values the message names, such as `{ min: 8 }`",
		}),
});

const fieldIssueDetailsSchema = z.object({
	fields: z.record(z.string(), z.array(z.string())).meta({
		description: "Each invalid field's messages, by dotted path",
	}),
	issues: z.record(z.string(), z.array(fieldIssueSchema)).meta({
		description:
			"Each invalid field's codes, by the same paths and in the same order",
	}),
});

/** The body of every error response. It only describes it, in the OpenAPI document. */
export const errorResponseSchema = z.object({
	statusCode: z.int(),
	code: z.enum(ErrorCode),
	message: z.string(),
	details: z
		.union([fieldIssueDetailsSchema, z.record(z.string(), z.unknown())])
		.optional()
		.meta({
			description:
				"Extra context. A VALIDATION_ERROR about fields carries `fields` and `issues`.",
		}),
});

export type ErrorResponse = {
	statusCode: number;
	code: ErrorCode;
	message: string;
	details?: Record<string, unknown>;
};
