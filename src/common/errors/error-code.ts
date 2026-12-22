/**
 * Every `code` the API can return in an error body, for a client to branch on.
 * An app adds its own codes here, throws them with `DomainException` and
 * regenerates `openapi.json`.
 */
export const ErrorCode = {
	VALIDATION_ERROR: "VALIDATION_ERROR",
	UNAUTHORIZED: "UNAUTHORIZED",
	/** A signed-in user sent a wrong current password. Their session is fine. */
	INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
	FORBIDDEN: "FORBIDDEN",
	NOT_FOUND: "NOT_FOUND",
	CONFLICT: "CONFLICT",
	TOO_MANY_REQUESTS: "TOO_MANY_REQUESTS",
	NOT_IMPLEMENTED: "NOT_IMPLEMENTED",
	INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
