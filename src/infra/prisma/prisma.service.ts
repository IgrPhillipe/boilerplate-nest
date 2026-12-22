import {
	Injectable,
	type OnApplicationShutdown,
	type OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Pool, QueryConfig } from "pg";

import type { Env } from "@/config";

import { createPool, createPrismaAdapter } from "./adapter";
import { PrismaClient } from "./generated/client";

@Injectable()
export class PrismaService
	extends PrismaClient
	implements OnModuleInit, OnApplicationShutdown
{
	private readonly pool: Pool;

	constructor(config: ConfigService<Env, true>) {
		const url = config.get("DATABASE_URL", { infer: true });
		const pool = createPool(url);
		super({ adapter: createPrismaAdapter(url, pool) });
		this.pool = pool;
	}

	async onModuleInit() {
		await this.$connect();
	}

	// Not before: Nest closes the HTTP server, and waits for its requests, between
	// `onModuleDestroy` and this hook. A query sent after `$disconnect` opens a
	// new pool, which nothing would close.
	async onApplicationShutdown() {
		await this.$disconnect();
	}

	/**
	 * Runs a cheap query on a connection of the app's pool. Past `timeoutMs` the
	 * pool closes that connection, which a query of the Prisma client can't ask
	 * for. It throws the error of `pg`, whose message can name the host or user.
	 */
	async ping(timeoutMs: number): Promise<void> {
		const query: QueryConfig & { query_timeout: number } = {
			text: "SELECT 1",
			query_timeout: timeoutMs,
		};
		await this.pool.query(query);
	}
}
