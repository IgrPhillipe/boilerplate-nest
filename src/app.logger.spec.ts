import { createServer } from "node:http";
import { Writable } from "node:stream";

import { pinoHttp } from "pino-http";
import request from "supertest";
import { expect, test } from "vitest";

import { buildLoggerOptions } from "./app.logger";

test("a logged request keeps its credentials and its body out of the log", async () => {
	const lines: string[] = [];
	const destination = new Writable({
		write: (chunk: Buffer, _encoding, done) => {
			lines.push(chunk.toString());
			done();
		},
	});
	const logger = pinoHttp(
		buildLoggerOptions("production").pinoHttp,
		destination,
	);
	const server = createServer((req, res) => {
		// As the body parser of the app leaves it.
		Object.assign(req, { body: { password: "secret-password" } });
		logger(req, res);
		res.setHeader("Set-Cookie", "refresh=secret-refresh");
		res.end();
	});

	await request(server)
		.post("/auth/login")
		.set("Authorization", "Bearer secret-token")
		.set("Cookie", "session=secret-session");

	const log = lines.join("");
	expect(log).toContain('"url":"/auth/login"');
	expect(log).not.toContain("secret-");
});
