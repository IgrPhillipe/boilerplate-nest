import {
	HttpStatus,
	type StandardSchemaValidationPipeOptions,
} from "@nestjs/common";

import { DomainException, ErrorCode } from "@/common/errors";

type Issues = Parameters<
	NonNullable<StandardSchemaValidationPipeOptions["exceptionFactory"]>
>[0];

/** `items.0.name`, or `""` for a problem with the whole input. */
const pathOf = ({ path = [] }: Issues[number]) =>
	path
		.map((segment) =>
			String(typeof segment === "object" ? segment.key : segment),
		)
		.join(".");

/** The 400 VALIDATION_ERROR a request with invalid input gets. */
export const validationExceptionFactory = (issues: Issues) => {
	// A Map, since a client can send a key such as `constructor`.
	const fields = new Map<string, string[]>();
	for (const issue of issues) {
		const path = pathOf(issue);
		fields.set(path, [...(fields.get(path) ?? []), issue.message]);
	}

	return new DomainException({
		status: HttpStatus.BAD_REQUEST,
		code: ErrorCode.VALIDATION_ERROR,
		message: "Validation failed",
		details: { fields: Object.fromEntries(fields) },
	});
};
