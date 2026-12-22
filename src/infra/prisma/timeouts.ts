/**
 * How long a request may wait for a connection: for a new one to open, or for a
 * place in a full pool. Without a limit, both wait forever.
 */
export const CONNECT_TIMEOUT_MS = 5_000;

/**
 * How long a connection may pass no data, in either direction, before it is
 * closed. It frees the ones whose answer was lost in an outage, and it also cuts
 * a query that sends nothing back for this long. Postgres rolls an open
 * transaction back, but may still finish and save a single write.
 */
export const SILENCE_TIMEOUT_MS = 30_000;

/** How long the database may take to answer the readiness check. */
export const READINESS_TIMEOUT_MS = 2_000;
