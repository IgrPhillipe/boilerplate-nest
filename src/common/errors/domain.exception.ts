import { HttpException, type HttpStatus } from "@nestjs/common";

import type { ErrorCode } from "./error-code";

type DomainError = {
	status: HttpStatus;
	code: ErrorCode;
	message: string;
	details?: Record<string, unknown>;
};

/**
 * An error with a stable `code` and, when useful, `details`. Its message and
 * details reach the client as they are, so they never carry internal data.
 */
export class DomainException extends HttpException {
	readonly code: ErrorCode;
	readonly details?: Record<string, unknown>;

	constructor({ status, code, message, details }: DomainError) {
		super({ statusCode: status, code, message, details }, status);
		this.code = code;
		this.details = details;
	}
}
