import {
	Injectable,
	type OnModuleDestroy,
	type OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { Env } from "@/config";

import { createPrismaAdapter } from "./adapter";
import { PrismaClient } from "./generated/client";

@Injectable()
export class PrismaService
	extends PrismaClient
	implements OnModuleInit, OnModuleDestroy
{
	constructor(config: ConfigService<Env, true>) {
		super({
			adapter: createPrismaAdapter(config.get("DATABASE_URL", { infer: true })),
		});
	}

	async onModuleInit() {
		await this.$connect();
	}

	async onModuleDestroy() {
		await this.$disconnect();
	}
}
