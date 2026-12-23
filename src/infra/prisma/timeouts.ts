/**
 * How long a request may wait for a connection: for a new one to open, or for a
 * place in a full pool. Without a limit, both wait forever.
 */
export const CONNECT_TIMEOUT_MS = 5_000;

/** How long the database may take to answer the readiness check. */
export const READINESS_TIMEOUT_MS = 2_000;
