import { Injectable, ServiceUnavailableException } from "@nestjs/common";

import { PrismaService } from "@/infra/prisma/prisma.service";
import { READINESS_TIMEOUT_MS } from "@/infra/prisma/timeouts";

import type { HealthDto } from "./health.schema";

@Injectable()
export class AppService {
	private databaseCheck?: Promise<unknown>;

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
		const timeout = new Promise<Error>((resolve) => {
			timer = setTimeout(
				resolve,
				READINESS_TIMEOUT_MS,
				new Error(`No answer in ${READINESS_TIMEOUT_MS} ms`),
			);
		});
		const failure = await Promise.race([this.databaseCheck, timeout]);
		clearTimeout(timer);

		if (failure) {
			throw new ServiceUnavailableException("The database isn't ready", {
				cause: failure,
			});
		}
		return { status: "ok" };
	}

	/** Returns the failure, or undefined when the database answers. */
	private async checkDatabase(): Promise<unknown> {
		try {
			await this.prisma.ping(READINESS_TIMEOUT_MS);
			return undefined;
		} catch (error) {
			return error;
		}
	}
}
