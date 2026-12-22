import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { validateEnv } from "@/config";
import { startPostgresProxy } from "@/tests/fixtures/postgres-proxy";
import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

import { createTestApp, reset, type TestApp } from "./app";

// Shorter than the real ones, in the same order.
vi.mock("@/infra/prisma/timeouts", () => ({
	READINESS_TIMEOUT_MS: 200,
	CONNECT_TIMEOUT_MS: 1_000,
	SILENCE_TIMEOUT_MS: 6_000,
}));

/** Before the silence timeout, so the shorter ones must have freed the pool. */
const SOON_MS = 2_500;
/** Past the silence timeout, for queries only it can cut. */
const EVENTUALLY_MS = 8_000;

const EMAIL = "user@example.com";
const POOL_SIZE = 10;

describe("Database outage", () => {
	let t: TestApp;
	let database: Awaited<ReturnType<typeof startPostgresProxy>>;

	beforeEach(async () => {
		const direct = await createTestApp();
		await reset(direct);
		await createUser(direct.prisma, { email: EMAIL });
		await direct.close();

		database = await startPostgresProxy(validateEnv(process.env).DATABASE_URL);
		t = await createTestApp({ env: { DATABASE_URL: database.url } });
		await t.app.listen(0);
	});
	afterEach(async () => {
		await database.stop();
		await t.close();
	});

	const sendLogin = () =>
		t.api().post("/auth/login").send({ email: EMAIL, password: TEST_PASSWORD });

	const sendLogins = () =>
		Promise.all(Array.from({ length: POOL_SIZE }, () => sendLogin()));

	/** Fills the pool with open connections. */
	const openConnections = async () => {
		await Promise.all(
			Array.from(
				{ length: POOL_SIZE },
				() => t.prisma.$queryRaw`SELECT 1 FROM pg_sleep(0.2)`,
			),
		);
	};

	/** Asks for readiness more times than the pool has connections, one by one. */
	const probe = async () => {
		const statuses = new Set<number>();
		for (let i = 0; i < POOL_SIZE + 3; i++) {
			statuses.add((await t.api().get("/health/ready")).status);
		}
		return [...statuses];
	};

	const waitUntilReady = (timeout: number) =>
		vi.waitFor(() => t.api().get("/health/ready").expect(200), { timeout });

	const HANGS = [
		["never finish opening", undefined],
		["were already open", openConnections],
	] as const;

	test.each(HANGS)(
		"logs in again after readiness checks hang on connections that %s",
		async (_, prepare) => {
			await prepare?.();
			database.hang();
			const during = await probe();
			database.resume();

			const ready = await waitUntilReady(SOON_MS);
			const login = await sendLogin();

			expect(during).toEqual([503]);
			expect(ready.status).toBe(200);
			expect(login.status).toBe(200);
		},
	);

	test.each(HANGS)(
		"logs in again after logins hang on connections that %s",
		async (_, prepare) => {
			await prepare?.();
			database.hang();
			const during = sendLogins();
			await probe();
			database.resume();

			const ready = await waitUntilReady(EVENTUALLY_MS);
			const login = await sendLogin();

			expect(ready.status).toBe(200);
			expect(login.status).toBe(200);
			expect((await during).map(({ status }) => status)).not.toContain(200);
		},
	);

	test("holds one connection when readiness checks hang one after the other", async () => {
		database.hang();

		await probe();

		// Two while the proxy sees a new one before the end of the last.
		expect(database.connections().open).toBeLessThanOrEqual(2);
	});

	test("lets a query run longer than a readiness check or a connection may take", async () => {
		const slow = t.prisma.$queryRaw`SELECT 1 AS "one" FROM pg_sleep(1.5)`;

		await expect(slow).resolves.toEqual([{ one: 1 }]);
	});

	test("cuts a query, and rolls back its transaction, when it is silent for too long", async () => {
		const slow = t.prisma.$transaction(
			async (tx) => {
				await tx.user.updateMany({ data: { name: "Changed" } });
				await tx.$queryRaw`SELECT 1 FROM pg_sleep(8)`;
			},
			// Prisma's own limit is 5 seconds.
			{ timeout: 20_000 },
		);

		await expect(slow).rejects.toThrow();
		const user = await t.prisma.user.findFirstOrThrow();
		expect(user.name).not.toBe("Changed");
	});

	test("closes while queries hang", async () => {
		await openConnections();
		database.hang();
		const logins = sendLogins();
		await probe();

		await t.close();

		expect((await logins).map(({ status }) => status)).not.toContain(200);
	});
});
