import { STATUS_CODES } from "node:http";

import {
	type ArgumentsHost,
	Catch,
	type ExceptionFilter,
	HttpException,
	HttpStatus,
	Logger,
} from "@nestjs/common";
import type { Response } from "express";

import {
	DomainException,
	ErrorCode,
	type ErrorResponse,
} from "@/common/errors";
import { Prisma } from "@/infra/prisma/generated/client";

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
	[HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
	[HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
	[HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
	[HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
	[HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.TOO_MANY_REQUESTS,
	[HttpStatus.NOT_IMPLEMENTED]: ErrorCode.NOT_IMPLEMENTED,
};

const codeFor = (status: number): ErrorCode =>
	CODE_BY_STATUS[status] ??
	(status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.VALIDATION_ERROR);

/** The standard name of a status, the only message a 5xx sends. */
const reasonOf = (status: number) =>
	STATUS_CODES[status] ?? "Internal Server Error";

const messageOf = (exception: HttpException): string => {
	const response = exception.getResponse();
	if (typeof response === "string") return response;
	const { message } = response as { message?: unknown };
	if (Array.isArray(message)) return message.join("; ");
	return typeof message === "string" ? message : exception.message;
};

/**
 * What a unique violation says, by the name of the index: the `pg` adapter
 * names only that. A new unique index gets its entry here, or the client gets
 * a message that names no field.
 */
const UNIQUE_CONSTRAINTS: Record<string, { message: string; field: string }> = {
	User_email_active_key: {
		message: "This email is already in use",
		field: "email",
	},
};

const uniqueConstraint = (error: Prisma.PrismaClientKnownRequestError) => {
	const meta = error.meta as
		| { driverAdapterError?: { cause?: { constraint?: { index?: unknown } } } }
		| undefined;
	const index = meta?.driverAdapterError?.cause?.constraint?.index;
	return typeof index === "string" ? UNIQUE_CONSTRAINTS[index] : undefined;
};

const conflict = (message: string): ErrorResponse => ({
	statusCode: HttpStatus.CONFLICT,
	code: ErrorCode.CONFLICT,
	message,
});

/** The Prisma errors a request can cause; any other one is a 500. */
const fromPrismaError = (
	error: Prisma.PrismaClientKnownRequestError,
): ErrorResponse | undefined => {
	switch (error.code) {
		// Unique constraint failed
		case "P2002": {
			const known = uniqueConstraint(error);
			return known
				? { ...conflict(known.message), details: { field: known.field } }
				: conflict("A record with these values already exists");
		}
		// Foreign key constraint failed: the related record is missing or still in use
		case "P2003":
			return conflict("Related record constraint failed");
		// Record to update or delete does not exist
		case "P2025":
			return {
				statusCode: HttpStatus.NOT_FOUND,
				code: ErrorCode.NOT_FOUND,
				message: "Record not found",
			};
		default:
			return undefined;
	}
};

/** Maps anything thrown to the API's error body, `{ statusCode, code, message, details? }`. */
export const toErrorResponse = (exception: unknown): ErrorResponse => {
	if (exception instanceof DomainException) {
		const { code, message, details } = exception;
		return {
			statusCode: exception.getStatus(),
			code,
			message,
			...(details && { details }),
		};
	}

	if (exception instanceof HttpException) {
		const statusCode = exception.getStatus();
		return {
			statusCode,
			code: codeFor(statusCode),
			// A 5xx message may describe the server, so it stays in the log.
			message: statusCode >= 500 ? reasonOf(statusCode) : messageOf(exception),
		};
	}

	if (exception instanceof Prisma.PrismaClientKnownRequestError) {
		const body = fromPrismaError(exception);
		if (body) return body;
	}

	return {
		statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
		code: ErrorCode.INTERNAL_ERROR,
		message: "Internal server error",
	};
};

/**
 * What the log keeps of an error: type, message, code, stack and cause. Its
 * other properties are left out, since they can hold the data of the request.
 * A Prisma message quotes the query and its values, so only the stack frames
 * of a Prisma error are kept.
 */
export const describeError = (
	error: unknown,
	depth = 0,
): Record<string, unknown> => {
	if (!(error instanceof Error)) {
		return typeof error === "string"
			? { message: error }
			: { type: typeof error };
	}

	const { message, stack = "", cause } = error;
	const { name, code } = error as { name?: unknown; code?: unknown };
	// A library can clear `name`, and describing an error must not throw.
	const type = typeof name === "string" ? name : error.constructor.name;
	const isPrisma = type.startsWith("PrismaClient");
	const frames = stack
		.slice(stack.indexOf(message) + message.length)
		.split("\n")
		.filter((line) => /^\s+at /.test(line));

	return {
		type,
		...(typeof code === "string" && { code }),
		...(!isPrisma && { message }),
		stack: isPrisma ? frames.join("\n") : stack,
		...(cause !== undefined &&
			depth < 2 && { cause: describeError(cause, depth + 1) }),
	};
};

/** Registered globally in configureApp, so every error shares one body. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
	private readonly logger = new Logger(AllExceptionsFilter.name);

	catch(exception: unknown, host: ArgumentsHost): void {
		const response = host.switchToHttp().getResponse<Response>();
		const body = toErrorResponse(exception);

		if (body.statusCode >= 500 || response.headersSent) {
			// Not `err`: pino's serializer for that key rewrites the type and
			// drops the cause.
			this.logger.error(
				{ error: describeError(exception) },
				"Request failed with an error",
			);
		}

		if (!response.headersSent) {
			if (exception instanceof DomainException && exception.headers) {
				response.set(exception.headers);
			}
			response.status(body.statusCode).json(body);
		} else if (!response.writableEnded) {
			// Ending it would pass the partial body off as complete.
			response.destroy();
		}
	}
}
