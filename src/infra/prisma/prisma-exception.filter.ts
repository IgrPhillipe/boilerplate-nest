import {
	type ArgumentsHost,
	Catch,
	ConflictException,
	type ExceptionFilter,
	type HttpException,
	NotFoundException,
} from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";

import { Prisma } from "./generated/client";

/**
 * Maps Prisma errors that come from the request to HTTP errors instead of 500s.
 * Any other Prisma error falls through to Nest's default handler.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter
	extends BaseExceptionFilter
	implements ExceptionFilter
{
	override catch(
		error: Prisma.PrismaClientKnownRequestError,
		host: ArgumentsHost,
	) {
		const mapped = toHttpException(error);
		super.catch(mapped ?? error, host);
	}
}

const toHttpException = (
	error: Prisma.PrismaClientKnownRequestError,
): HttpException | undefined => {
	switch (error.code) {
		// Unique constraint failed
		case "P2002":
			return new ConflictException(
				`A record with this ${uniqueTarget(error)} already exists`,
			);
		// Foreign key constraint failed: the related record is missing or still in use
		case "P2003":
			return new ConflictException("Related record constraint failed");
		// Record to update or delete does not exist
		case "P2025":
			return new NotFoundException("Record not found");
		default:
			return undefined;
	}
};

const uniqueTarget = (error: Prisma.PrismaClientKnownRequestError) => {
	const meta = error.meta as
		| {
				target?: unknown;
				driverAdapterError?: { cause?: { constraint?: { fields?: unknown } } };
		  }
		| undefined;
	const fields =
		meta?.target ?? meta?.driverAdapterError?.cause?.constraint?.fields;
	return Array.isArray(fields) && fields.length ? fields.join(", ") : "value";
};
