import { Injectable, ServiceUnavailableException } from "@nestjs/common";

import { PrismaService } from "@/infra/prisma/prisma.service";

import type { HealthDto } from "./health.schema";

/** How long the database may take to answer the readiness query. */
export const READINESS_TIMEOUT_MS = 2_000;

@Injectable()
export class AppService {
	private readinessCheck?: Promise<void>;

	constructor(private readonly prisma: PrismaService) {}

	getHealth(): HealthDto {
		return { status: "ok" };
	}

	/** Requests that arrive together share one query, since the route is public. */
	async getReadiness(): Promise<HealthDto> {
		this.readinessCheck ??= this.checkDatabase().finally(() => {
			this.readinessCheck = undefined;
		});
		await this.readinessCheck;
		return { status: "ok" };
	}

	private async checkDatabase(): Promise<void> {
		let timer: NodeJS.Timeout | undefined;
		const timeout = new Promise<never>((_, reject) => {
			timer = setTimeout(
				() => reject(new Error(`No answer in ${READINESS_TIMEOUT_MS} ms`)),
				READINESS_TIMEOUT_MS,
			);
		});

		try {
			await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
		} catch (cause) {
			throw new ServiceUnavailableException("The database isn't ready", {
				cause,
			});
		} finally {
			clearTimeout(timer);
		}
	}
}
