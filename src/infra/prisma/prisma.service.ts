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
	 * Runs `SELECT 1`, and throws past `timeoutMs`. `query_timeout` closes the
	 * connection of a query that hangs, but doesn't cover the wait for one.
	 */
	async ping(timeoutMs: number): Promise<void> {
		const query: QueryConfig & { query_timeout: number } = {
			text: "SELECT 1",
			query_timeout: timeoutMs,
		};
		const timeout = new Promise<never>((_, reject) => {
			setTimeout(() => reject(new Error("Timeout")), timeoutMs).unref();
		});
		await Promise.race([this.pool.query(query), timeout]);
	}
}
