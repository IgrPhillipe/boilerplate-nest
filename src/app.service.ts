import { Injectable, ServiceUnavailableException } from "@nestjs/common";

import { PrismaService } from "@/infra/prisma/prisma.service";
import { READINESS_TIMEOUT_MS } from "@/infra/prisma/timeouts";

import type { HealthDto } from "./health.schema";

@Injectable()
export class AppService {
	private databaseCheck?: Promise<string | undefined>;

	constructor(private readonly prisma: PrismaService) {}

	getHealth(): HealthDto {
		return { status: "ok" };
	}

	/**
	 * Requests share one check until it ends, even after they stop waiting for it.
	 * The route is public, so its checks must hold one connection at most.
	 */
	async getReadiness(): Promise<HealthDto> {
		this.databaseCheck ??= this.checkDatabase().finally(() => {
			this.databaseCheck = undefined;
		});

		let timer: NodeJS.Timeout | undefined;
		const timeout = new Promise<string>((resolve) => {
			timer = setTimeout(resolve, READINESS_TIMEOUT_MS, "TIMEOUT");
		});
		const failure = await Promise.race([this.databaseCheck, timeout]);
		clearTimeout(timer);

		if (failure !== undefined) {
			throw new ServiceUnavailableException("The database isn't ready", {
				cause: failure,
			});
		}
		return { status: "ok" };
	}

	/** Returns the code of the failure, or undefined when the database answers. */
	private async checkDatabase(): Promise<string | undefined> {
		try {
			await this.prisma.ping(READINESS_TIMEOUT_MS);
			return undefined;
		} catch (error) {
			return failureCode(error);
		}
	}
}

/** The failures `pg` gives no code to, by their whole message. */
const CODE_BY_MESSAGE: Partial<Record<string, string>> = {
	"Query read timeout": "TIMEOUT",
	"Connection terminated due to connection timeout": "TIMEOUT",
	"timeout exceeded when trying to connect": "TIMEOUT",
	"Connection terminated unexpectedly": "CONNECTION_CLOSED",
	"The server does not support SSL connections": "SSL_NOT_SUPPORTED",
};

/**
 * Why the database didn't answer: the code of Node (`ECONNREFUSED`) or Postgres
 * (`28P01`, a wrong password). The message can hold the host or the user, so it
 * is never returned.
 */
const failureCode = (error: unknown): string => {
	const { code, message } = error as { code?: unknown; message?: unknown };
	if (typeof code === "string") return code;
	return CODE_BY_MESSAGE[String(message)] ?? "UNKNOWN";
};
