import { HttpException, type HttpStatus } from "@nestjs/common";

import type { ErrorCode } from "./error-code";

type DomainError = {
	status: HttpStatus;
	code: ErrorCode;
	message: string;
	details?: Record<string, unknown>;
	/** Response headers, such as `Retry-After`. */
	headers?: Record<string, string>;
};

/**
 * An error with a stable `code` and, when useful, `details`. Its message and
 * details reach the client as they are, so they never carry internal data.
 */
export class DomainException extends HttpException {
	readonly code: ErrorCode;
	readonly details?: Record<string, unknown>;
	readonly headers?: Record<string, string>;

	constructor({ status, code, message, details, headers }: DomainError) {
		super({ statusCode: status, code, message, details }, status);
		this.code = code;
		this.details = details;
		this.headers = headers;
	}
}
