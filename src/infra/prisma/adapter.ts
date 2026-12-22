import { Socket } from "node:net";

import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { CONNECT_TIMEOUT_MS, SILENCE_TIMEOUT_MS } from "./timeouts";

/**
 * A socket that closes itself when it goes silent. Not `query_timeout`, which
 * leaves the connection open: a transaction it cuts could go back to the pool
 * unfinished, and swallow the next writes.
 */
const createSocket = () => {
	const socket = new Socket();
	return socket.setTimeout(SILENCE_TIMEOUT_MS, () =>
		socket.destroy(new Error("The database connection went silent")),
	);
};

export const createPool = (url: string) =>
	new Pool({
		connectionString: url,
		connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
		stream: createSocket,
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
