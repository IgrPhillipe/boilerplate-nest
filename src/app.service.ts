import { Injectable, ServiceUnavailableException } from "@nestjs/common";

import { PrismaService } from "@/infra/prisma/prisma.service";
import { READINESS_TIMEOUT_MS } from "@/infra/prisma/timeouts";

import type { HealthDto } from "./health.schema";

@Injectable()
export class AppService {
	constructor(private readonly prisma: PrismaService) {}

	getHealth(): HealthDto {
		return { status: "ok" };
	}

	async getReadiness(): Promise<HealthDto> {
		try {
			await this.prisma.ping(READINESS_TIMEOUT_MS);
		} catch (error) {
			// Only the log gets this message. The one of `pg` can name the host or user.
			const { code = "no answer" } = error as { code?: string };
			throw new ServiceUnavailableException(
				`The database isn't ready: ${code}`,
				{ cause: error },
			);
		}
		return { status: "ok" };
	}
}
