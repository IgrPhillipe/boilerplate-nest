import { Injectable, OnModuleInit } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { ApiConfig } from "@/config/config";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
	constructor() {
		const adapter = new PrismaPg({
			connectionString: ApiConfig.DATABASE_URL,
		});

		super({ adapter });
	}

	async onModuleInit() {
		await this.$connect();
	}
}
