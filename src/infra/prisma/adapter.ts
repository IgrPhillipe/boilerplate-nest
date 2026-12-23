import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { CONNECT_TIMEOUT_MS } from "./timeouts";

export const createPool = (url: string) =>
	new Pool({
		connectionString: url,
		connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
	});

/**
 * The driver adapter of a database URL. The adapter ignores the `?schema=` the
 * Prisma CLI migrates, so it is passed on here. Disconnecting ends the pool.
 */
export const createPrismaAdapter = (url: string, pool = createPool(url)) =>
	new PrismaPg(pool, {
		schema: new URL(url).searchParams.get("schema") ?? undefined,
		disposeExternalPool: true,
	});
