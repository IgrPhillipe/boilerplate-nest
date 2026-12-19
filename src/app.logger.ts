import type { Options } from "pino-http";

import type { Env } from "@/config";

/** pino-pretty is a dev dependency, so the production Docker image does not ship it. */
const prettyTransport = () => {
	try {
		require.resolve("pino-pretty");
		return { target: "pino-pretty" };
	} catch {
		return undefined;
	}
};

const LOG_LEVEL: Record<Env["NODE_ENV"], string> = {
	development: "debug",
	production: "info",
	test: "silent",
};

/**
 * Credentials pino-http would log with each request and response. Request
 * bodies aren't logged, so a password in a login body never reaches the log.
 */
const REDACTED_PATHS = [
	"req.headers.authorization",
	"req.headers.cookie",
	'res.headers["set-cookie"]',
];

/** The options of `LoggerModule`: JSON in production, credentials redacted. */
export const buildLoggerOptions = (
	nodeEnv: Env["NODE_ENV"],
): { pinoHttp: Options } => ({
	pinoHttp: {
		level: LOG_LEVEL[nodeEnv],
		redact: REDACTED_PATHS,
		// Production logs stay as JSON.
		transport: nodeEnv === "development" ? prettyTransport() : undefined,
	},
});
