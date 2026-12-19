import { createServer } from "node:http";
import { Writable } from "node:stream";

import { pinoHttp } from "pino-http";
import request from "supertest";
import { describe, expect, test } from "vitest";

import { buildLoggerOptions } from "./app.logger";

const SECRETS = ["Bearer access-token", "session=abc", "refresh=xyz"];

/** Serves one request through the production logger and returns what it logged. */
const logOneRequest = async () => {
	const lines: string[] = [];
	const destination = new Writable({
		write: (chunk: Buffer, _encoding, done) => {
			lines.push(chunk.toString());
			done();
		},
	});
	const { pinoHttp: options } = buildLoggerOptions("production");
	const logger = pinoHttp(options, destination);
	const server = createServer((req, res) => {
		logger(req, res);
		res.setHeader("Set-Cookie", SECRETS[2]);
		res.end("ok");
	});

	await request(server)
		.get("/users")
		.set("Authorization", SECRETS[0])
		.set("Cookie", SECRETS[1]);

	return lines.join("");
};

describe("buildLoggerOptions", () => {
	test("a logged request keeps its credentials out of the log", async () => {
		const log = await logOneRequest();

		expect(log).toContain('"url":"/users"');
		for (const secret of SECRETS) expect(log).not.toContain(secret);
		expect(log).toContain('"authorization":"[Redacted]"');
		expect(log).toContain('"cookie":"[Redacted]"');
		expect(log).toContain('"set-cookie":"[Redacted]"');
	});
});
