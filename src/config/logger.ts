import type { Options } from "pino-http";

import type { Env } from "./config";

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

/** The request logger's options (`nestjs-pino`'s `pinoHttp`). */
export const loggerOptions = (nodeEnv: Env["NODE_ENV"]): Options => ({
	level: LOG_LEVEL[nodeEnv],
	// Each request line logs its headers, which carry the access or refresh token.
	redact: {
		paths: [
			"req.headers.authorization",
			"req.headers.cookie",
			'res.headers["set-cookie"]',
		],
		censor: "[Redacted]",
	},
	// Production logs stay as JSON.
	transport: nodeEnv === "development" ? prettyTransport() : undefined,
});
