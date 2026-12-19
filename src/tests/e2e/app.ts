import { PrismaService } from "@infra/prisma/prisma.service";
import type { INestApplication, InjectionToken, Type } from "@nestjs/common";
import { ModulesContainer } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import {
	getOptionsToken,
	getStorageToken,
	type ThrottlerOptions,
	type ThrottlerStorageService,
} from "@nestjs/throttler";
import { createUser, TEST_PASSWORD } from "@tests/fixtures/users";
import request from "supertest";
import type { App } from "supertest/types";

import { AppModule } from "../../app.module";
import { configureApp } from "../../app.setup";

type TestAppOptions = {
	/** Providers to replace, such as the client of an outside service. */
	override?: { provide: InjectionToken; useValue: unknown }[];
};

/** Boots the real AppModule, with the same setup as `main.ts`, against the test database. */
export const createTestApp = async ({ override = [] }: TestAppOptions = {}) => {
	const builder = Test.createTestingModule({ imports: [AppModule] });
	for (const { provide, useValue } of override) {
		builder.overrideProvider(provide).useValue(useValue);
	}
	const moduleRef = await builder.compile();

	const app = configureApp(
		moduleRef.createNestApplication<INestApplication<App>>(),
	);
	await app.init();

	return {
		app,
		prisma: app.get(PrismaService),
		/** A fresh Supertest request against the app. */
		api: () => request(app.getHttpServer()),
		close: () => app.close(),
	};
};

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;

/**
 * A test app whose login throttler allows `limit` attempts per window. The other
 * throttlers and the window (`LOGIN_RATE_TTL_MS`) stay as the app configures them.
 */
export const createLimitedTestApp = async (limit: number) => {
	const configured = await Test.createTestingModule({
		imports: [AppModule],
	}).compile();
	const throttlers = configured.get<ThrottlerOptions[]>(getOptionsToken(), {
		strict: false,
	});
	await configured.close();

	return createTestApp({
		override: [
			{
				provide: getOptionsToken(),
				useValue: throttlers.map((throttler) =>
					throttler.name === "login" ? { ...throttler, limit } : throttler,
				),
			},
		],
	});
};

/** Every controller the app registered, from every module, as Nest routes them. */
export const listControllers = (t: TestApp): Type[] =>
	[...t.app.get(ModulesContainer).values()].flatMap((module) =>
		[...module.controllers.values()].map(({ metatype }) => metatype as Type),
	);

/** Names every table except Prisma's migration history, so a new model needs no change here. */
const listTables = async (t: TestApp) => {
	const rows = await t.prisma.$queryRaw<{ tablename: string }[]>`
		SELECT tablename FROM pg_tables
		WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
	return rows.map(({ tablename }) => `"${tablename.replaceAll('"', '""')}"`);
};

/** Empties every table and the rate-limit counters, so each test starts clean. */
export const reset = async (t: TestApp) => {
	const tables = await listTables(t);
	await t.prisma.$executeRawUnsafe(
		`TRUNCATE ${tables.join(", ")} RESTART IDENTITY CASCADE`,
	);
	// Clears the hits and the blocks, and stops the sweep timer, which restarts on the next hit.
	t.app.get<ThrottlerStorageService>(getStorageToken()).onApplicationShutdown();
};

export type TokenPair = { accessToken: string; refreshToken: string };

/** Logs in through `POST /auth/login` and returns the token pair. */
export const login = async (
	t: TestApp,
	email: string,
	password = TEST_PASSWORD,
): Promise<TokenPair> => {
	const response = await t
		.api()
		.post("/auth/login")
		.send({ email, password })
		.expect(200);

	return response.body as TokenPair;
};

/** Creates a user and logs them in. */
export const signIn = async (
	t: TestApp,
	data: { email: string; role?: "USER" | "ADMIN" },
) => {
	const user = await createUser(t.prisma, data);
	const { accessToken } = await login(t, data.email);
	return { id: user.id, token: accessToken };
};
