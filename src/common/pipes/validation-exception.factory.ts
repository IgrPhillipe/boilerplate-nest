import { HttpStatus } from "@nestjs/common";

import {
	DomainException,
	ErrorCode,
	type SchemaIssue,
	toFieldIssueDetails,
} from "@/common/errors";

/** The 400 VALIDATION_ERROR a request with invalid input gets. */
export const validationExceptionFactory = (issues: readonly SchemaIssue[]) =>
	new DomainException({
		status: HttpStatus.BAD_REQUEST,
		code: ErrorCode.VALIDATION_ERROR,
		message: "Validation failed",
		details: toFieldIssueDetails(issues),
	});
