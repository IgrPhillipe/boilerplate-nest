import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { type AddressInfo, createServer } from "node:net";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { validateEnv } from "@/config";
import { createPrismaAdapter } from "@/infra/prisma/adapter";
import { PrismaClient } from "@/infra/prisma/generated/client";
import { buildEnv } from "@/tests/fixtures/env";
import { startTlsPostgres } from "@/tests/fixtures/tls-postgres";

// The certificate of this server is signed by a CA that only the tests know.
let server: Awaited<ReturnType<typeof startTlsPostgres>>;

beforeAll(async () => {
	server = await startTlsPostgres();
});

afterAll(async () => {
	await server.close();
});

/** Connects as the app does, with the URL `validateEnv` resolves. */
const connectApp = async (env: Record<string, string>) => {
	const { DATABASE_URL } = validateEnv(buildEnv(env));
	const prisma = new PrismaClient({
		adapter: createPrismaAdapter(DATABASE_URL),
	});
	// The server hangs up after the first message, so this always rejects.
	await prisma.$queryRaw`SELECT 1`.catch(() => undefined);
	await prisma.$disconnect();
	return server.take();
};

/** Runs the Prisma CLI, which resolves the URL through `prisma.config.ts`. */
const connectCli = async (env: Record<string, string>) => {
	await new Promise((done) => {
		execFile(
			"pnpm",
			["exec", "prisma", "migrate", "status"],
			{ env: { ...process.env, ...env } },
			done,
		);
	});
	return server.take();
};

const freePort = async () => {
	const probe = createServer().listen(0, "127.0.0.1");
	await once(probe, "listening");
	const { port } = probe.address() as AddressInfo;
	probe.close();
	await once(probe, "close");
	return port;
};

/** Runs Prisma Studio, as `pnpm db:studio` does, and sends it one query. */
const connectStudio = async (env: Record<string, string>) => {
	const port = await freePort();
	// Node itself, with no `pnpm` in between, so that `kill` reaches Studio.
	const studio = spawn(
		process.execPath,
		[
			"node_modules/prisma/build/index.js",
			"studio",
			"--port",
			String(port),
			"--browser",
			"none",
		],
		{
			env: { ...process.env, ...env, CHECKPOINT_DISABLE: "1" },
			stdio: ["ignore", "pipe", "ignore"],
			// Ends it even if this process can't.
			timeout: 15_000,
			killSignal: "SIGKILL",
		},
	);
	const exited = once(studio, "exit");

	try {
		let output = "";
		for await (const chunk of studio.stdout) {
			output += String(chunk);
			if (output.includes("running at")) break;
		}
		expect(output).toContain("running at");
		// The server hangs up, and the driver may go on retrying: don't wait long.
		await fetch(`http://localhost:${port}/bff`, {
			method: "POST",
			body: JSON.stringify({
				procedure: "query",
				query: { sql: "SELECT 1", parameters: [] },
			}),
			signal: AbortSignal.timeout(3000),
		}).catch(() => undefined);
	} finally {
		studio.kill("SIGKILL");
		await exited;
	}
	return server.take();
};

describe.each([
	["the app", connectApp],
	["the Prisma CLI", connectCli],
	["Prisma Studio", connectStudio],
])("database SSL in %s", (_, connect) => {
	test("refuses an untrusted certificate with DB_SSL_MODE=verify-full", async () => {
		const env = {
			DATABASE_URL: server.url(),
			DB_SSL_MODE: "verify-full",
		};

		expect(await connect(env)).toEqual([]);
	});

	test("refuses it too when only the URL asks for sslmode=require", async () => {
		const env = { DATABASE_URL: `${server.url()}?sslmode=require` };

		expect(await connect(env)).toEqual([]);
	});

	test("accepts it once DB_SSL_CA names the CA that signed it", async () => {
		const env = {
			DATABASE_URL: server.url(),
			DB_SSL_MODE: "verify-full",
			DB_SSL_CA: server.ca,
		};

		expect(await connect(env)).toEqual(["tls"]);
	});

	test("refuses a certificate made for another host", async () => {
		const env = {
			DATABASE_URL: server.url("127.0.0.1"),
			DB_SSL_MODE: "verify-full",
			DB_SSL_CA: server.ca,
		};

		expect(await connect(env)).toEqual([]);
	});

	test("accepts any certificate with DB_SSL_MODE=no-verify", async () => {
		const env = { DATABASE_URL: server.url(), DB_SSL_MODE: "no-verify" };

		expect(await connect(env)).toEqual(["tls"]);
	});

	test("sends plain text with DB_SSL_MODE=disable", async () => {
		const env = { DATABASE_URL: server.url(), DB_SSL_MODE: "disable" };

		expect(await connect(env)).toEqual(["plain"]);
	});

	test("applies DB_SSL_MODE to a URL built from DB_*", async () => {
		const [host = "", port = ""] = new URL(server.url()).host.split(":");
		const env = {
			DATABASE_URL: "",
			DB_HOST: host,
			DB_PORT: port,
			DB_SSL_MODE: "no-verify",
		};

		expect(await connect(env)).toEqual(["tls"]);
	});
});
