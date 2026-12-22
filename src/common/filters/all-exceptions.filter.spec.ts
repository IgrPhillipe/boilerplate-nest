import {
	type ArgumentsHost,
	BadGatewayException,
	BadRequestException,
	ConflictException,
	ForbiddenException,
	InternalServerErrorException,
	Logger,
	NotFoundException,
	NotImplementedException,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ThrottlerException } from "@nestjs/throttler";
import { LoggerModule, Logger as PinoNestLogger } from "nestjs-pino";
import { afterEach, describe, expect, test, vi } from "vitest";

import { buildLoggerOptions } from "@/app.logger";
import { DomainException, ErrorCode } from "@/common/errors";
import { Prisma } from "@/infra/prisma/generated/client";

import {
	AllExceptionsFilter,
	describeError,
	toErrorResponse,
} from "./all-exceptions.filter";

const prismaError = (code: string, meta?: Record<string, unknown>) =>
	new Prisma.PrismaClientKnownRequestError("boom", {
		code,
		clientVersion: "7",
		meta,
	});

const INTERNAL = {
	statusCode: 500,
	code: "INTERNAL_ERROR",
	message: "Internal server error",
};

/** A response in the given state, and a host that hands it to the filter. */
const hostOf = (state: { headersSent: boolean; writableEnded: boolean }) => {
	const response = {
		...state,
		status: vi.fn().mockReturnThis(),
		json: vi.fn(),
		destroy: vi.fn(),
	};
	const host = {
		switchToHttp: () => ({ getResponse: () => response }),
	} as unknown as ArgumentsHost;
	return { response, host };
};

afterEach(() => vi.restoreAllMocks());

describe("toErrorResponse", () => {
	test("keeps a DomainException's code, message and details", () => {
		const error = new DomainException({
			status: 409,
			code: ErrorCode.CONFLICT,
			message: "Full",
			details: { id: "o1" },
		});

		expect(toErrorResponse(error)).toEqual({
			statusCode: 409,
			code: "CONFLICT",
			message: "Full",
			details: { id: "o1" },
		});
	});

	test.each([
		[new BadRequestException("Bad JSON"), 400, "VALIDATION_ERROR", "Bad JSON"],
		[new UnauthorizedException(), 401, "UNAUTHORIZED", "Unauthorized"],
		[new ForbiddenException(), 403, "FORBIDDEN", "Forbidden"],
		[new NotFoundException("Gone"), 404, "NOT_FOUND", "Gone"],
		[new ThrottlerException("Slow"), 429, "TOO_MANY_REQUESTS", "Slow"],
		[new NotImplementedException(), 501, "NOT_IMPLEMENTED", "Not Implemented"],
		[
			new BadGatewayException("db-1 down"),
			502,
			"INTERNAL_ERROR",
			"Bad Gateway",
		],
		[
			new ServiceUnavailableException("db-1 down"),
			503,
			"INTERNAL_ERROR",
			"Service Unavailable",
		],
		[
			new InternalServerErrorException("password is hunter2"),
			500,
			"INTERNAL_ERROR",
			"Internal Server Error",
		],
	])("maps %o to %i %s", (error, statusCode, code, message) => {
		expect(toErrorResponse(error)).toEqual({ statusCode, code, message });
	});

	test("joins the messages when an HttpException carries several", () => {
		const error = new BadRequestException(["name is empty", "code is taken"]);

		expect(toErrorResponse(error).message).toBe("name is empty; code is taken");
	});

	test("keeps the exception's own message when its body has none", () => {
		const error = new ConflictException({ table: "users" });

		expect(toErrorResponse(error).message).toBe(error.message);
	});

	const uniqueError = (index: string) =>
		prismaError("P2002", {
			driverAdapterError: { cause: { constraint: { index } } },
		});

	test("names the field of a known unique index", () => {
		const body = toErrorResponse(uniqueError("User_email_active_key"));

		expect(body).toEqual({
			statusCode: 409,
			code: "CONFLICT",
			message: "This email is already in use",
			details: { field: "email" },
		});
	});

	test.each([
		["an unknown index", uniqueError("Post_slug_key")],
		["no constraint", prismaError("P2002")],
	])("answers a 409 that names no field for %s", (_, error) => {
		expect(toErrorResponse(error)).toEqual({
			statusCode: 409,
			code: "CONFLICT",
			message: "A record with these values already exists",
		});
	});

	test.each([
		["P2003", 409, "CONFLICT", "Related record constraint failed"],
		["P2025", 404, "NOT_FOUND", "Record not found"],
	])(
		"maps the Prisma error %s to %i",
		(prismaCode, statusCode, code, message) => {
			expect(toErrorResponse(prismaError(prismaCode))).toEqual({
				statusCode,
				code,
				message,
			});
		},
	);

	test.each([
		["another Prisma error", prismaError("P2010", { table: "users" })],
		["an Error", new Error("connect ECONNREFUSED 10.0.0.5:5432")],
		["a thrown string", "secret"],
		["nothing", undefined],
	])("answers a bare 500 to %s", (_, error) => {
		expect(toErrorResponse(error)).toEqual(INTERNAL);
	});
});

describe("describeError", () => {
	test("keeps type, message, code, stack and cause, and no other property", () => {
		const error = Object.assign(
			new Error("failed", { cause: new Error("timeout") }),
			{ code: "E1", detail: "Key (email)=(a@b.c)" },
		);

		const description = describeError(error);

		expect(description).toEqual({
			type: "Error",
			code: "E1",
			message: "failed",
			stack: error.stack,
			cause: describeError(error.cause),
		});
		expect(JSON.stringify(description)).not.toContain("a@b.c");
	});

	test("leaves out the message of a Prisma error, which quotes the query", () => {
		const error = new Prisma.PrismaClientValidationError(
			'Invalid invocation:\n{ data: { password: "hash-of-hunter2" } }',
			{ clientVersion: "7" },
		);

		const description = describeError(error);

		expect(description.type).toBe("PrismaClientValidationError");
		expect(description.stack).toMatch(/^\s+at /);
		expect(JSON.stringify(description)).not.toContain("hunter2");
	});

	test("describes an error whose name is undefined by its class", () => {
		const error = Object.assign(new TypeError("boom"), { name: undefined });

		const description = describeError(error);

		expect(description).toMatchObject({ type: "TypeError", message: "boom" });
	});

	test("stops at the third error of a chain of causes", () => {
		const error = new Error("a");
		error.cause = error;

		const description = describeError(error);

		expect(description).toHaveProperty("cause.cause.message", "a");
		expect(description).not.toHaveProperty("cause.cause.cause");
	});

	test.each([
		["a string", "boom", { message: "boom" }],
		["an object", { password: "hunter2" }, { type: "object" }],
	])("describes %s that was thrown", (_, thrown, expected) => {
		expect(describeError(thrown)).toEqual(expected);
	});
});

describe("AllExceptionsFilter", () => {
	const filter = new AllExceptionsFilter();

	test("logs a 500 and answers without its message", () => {
		const log = vi.spyOn(Logger.prototype, "error").mockReturnValue();
		const { response, host } = hostOf({
			headersSent: false,
			writableEnded: false,
		});

		filter.catch(new Error("boom"), host);

		expect(response.json).toHaveBeenCalledWith(INTERNAL);
		expect(log).toHaveBeenCalledOnce();
	});

	test("writes the type, code and causes of an error to the log", async () => {
		const lines: string[] = [];
		const { pinoHttp } = buildLoggerOptions("production");
		const destination = { write: (line: string) => void lines.push(line) };
		const moduleRef = await Test.createTestingModule({
			imports: [LoggerModule.forRoot({ pinoHttp: [pinoHttp, destination] })],
		}).compile();
		Logger.overrideLogger(moduleRef.get(PinoNestLogger));
		const error = Object.assign(
			new TypeError("failed", { cause: new RangeError("timeout") }),
			{ code: "E1" },
		);
		const { host } = hostOf({ headersSent: false, writableEnded: false });

		filter.catch(error, host);
		Logger.overrideLogger(new Logger());
		await moduleRef.close();

		expect(JSON.parse(lines.join(""))).toMatchObject({
			error: {
				type: "TypeError",
				code: "E1",
				message: "failed",
				cause: { type: "RangeError", message: "timeout" },
			},
		});
	});

	test("leaves a client error out of the log", () => {
		const log = vi.spyOn(Logger.prototype, "error").mockReturnValue();
		const { host } = hostOf({ headersSent: false, writableEnded: false });

		filter.catch(new NotFoundException(), host);

		expect(log).not.toHaveBeenCalled();
	});

	test.each([
		{ state: "is still open", writableEnded: false, destroyed: 1 },
		{ state: "has ended", writableEnded: true, destroyed: 0 },
	])(
		"writes nothing when a started response $state",
		({ writableEnded, destroyed }) => {
			const log = vi.spyOn(Logger.prototype, "error").mockReturnValue();
			const { response, host } = hostOf({ headersSent: true, writableEnded });

			filter.catch(new NotFoundException(), host);

			expect(response.status).not.toHaveBeenCalled();
			expect(response.destroy).toHaveBeenCalledTimes(destroyed);
			expect(log).toHaveBeenCalledOnce();
		},
	);
});
