import { once } from "node:events";
import { type IncomingMessage, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { validateEnv } from "@/config";
import { startPostgresProxy } from "@/tests/fixtures/postgres-proxy";
import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

import { createTestApp, reset, type TestApp } from "./app";

const EMAIL = "user@example.com";

describe("Shutdown", () => {
	let t: TestApp;
	/** Connected straight to the database, so it isn't counted or closed. */
	let other: TestApp;
	let database: Awaited<ReturnType<typeof startPostgresProxy>>;

	beforeEach(async () => {
		other = await createTestApp();
		await reset(other);
		await createUser(other.prisma, { email: EMAIL });
		database = await startPostgresProxy(validateEnv(process.env).DATABASE_URL);
		t = await createTestApp({ env: { DATABASE_URL: database.url } });
		await t.app.listen(0);
	});
	afterEach(async () => {
		await database.stop();
		await other.close();
	});

	test("answers a request still arriving, then closes the server and the database connections", async () => {
		const server = t.app.getHttpServer() as Server;
		const body = JSON.stringify({ email: EMAIL, password: TEST_PASSWORD });
		const login = request({
			port: (server.address() as AddressInfo).port,
			method: "POST",
			path: "/auth/login",
			headers: {
				"content-type": "application/json",
				"content-length": Buffer.byteLength(body),
			},
		});
		const answered = once(login, "response");
		const arrived = once(server, "request");
		login.flushHeaders();
		await arrived;

		const closed = t.close();
		// A round trip to the database, so the shutdown is under way.
		await other.prisma.ping(1_000);
		login.end(body);
		const [response] = (await answered) as [IncomingMessage];
		response.resume();
		await closed;

		expect(response.statusCode).toBe(200);
		expect(server.listening).toBe(false);
		await expect.poll(() => database.connections().open).toBe(0);
	});
});
