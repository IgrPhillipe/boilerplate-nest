import { createServer } from "node:http";
import { Writable } from "node:stream";

import { pinoHttp } from "pino-http";
import request from "supertest";

import { loggerOptions } from "./logger";

const TOKEN = "fixture-access-token";

interface LoggedRequest {
	line: string;
	headers: Record<string, unknown>;
}

/** Sends one request through the production logger and returns its "request completed" line. */
const logOneRequest = async (
	headers: Record<string, string>,
): Promise<LoggedRequest> => {
	let completed!: (line: string) => void;
	const line = new Promise<string>((resolve) => {
		completed = resolve;
	});
	const output = new Writable({
		write(chunk: Buffer, _encoding, done) {
			const text = chunk.toString();
			if (text.includes('"request completed"')) completed(text);
			done();
		},
	});
	const logRequest = pinoHttp(loggerOptions("production"), output);
	const server = createServer((req, res) => {
		logRequest(req, res);
		res.end();
	});

	await request(server).get("/users").set(headers);
	const text = await line;
	const { req } = JSON.parse(text) as {
		req: { headers: Record<string, unknown> };
	};
	return { line: text, headers: req.headers };
};

describe("loggerOptions", () => {
	test("hides the bearer token when a request sends an Authorization header", async () => {
		const authorization = `Bearer ${TOKEN}`;

		const logged = await logOneRequest({ Authorization: authorization });

		expect(logged.line).not.toContain(TOKEN);
		expect(logged.headers.authorization).toBe("[Redacted]");
	});

	test("hides the cookies when a request sends a Cookie header", async () => {
		const cookie = `refresh_token=${TOKEN}`;

		const logged = await logOneRequest({ Cookie: cookie });

		expect(logged.line).not.toContain(TOKEN);
		expect(logged.headers.cookie).toBe("[Redacted]");
	});
});
