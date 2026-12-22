import type { INestApplication, InjectionToken, Type } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModulesContainer } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";

import { AppModule } from "@/app.module";
import { configureApp } from "@/app.setup";
import { type Env, validateEnv } from "@/config";
import { PrismaService } from "@/infra/prisma/prisma.service";
import { LoginAttempts } from "@/modules/auth/login-attempts.service";
import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

type TestAppOptions = {
	/** Providers to replace, such as the client of an outside service. */
	override?: { provide: InjectionToken; useValue: unknown }[];
	/** Variables to change, as the app reads them once validated. */
	env?: Partial<Env>;
};

/** Boots the real AppModule, with the same setup as `main.ts`, against the test database. */
export const createTestApp = async ({
	override = [],
	env,
}: TestAppOptions = {}) => {
	const builder = Test.createTestingModule({ imports: [AppModule] });
	for (const { provide, useValue } of override) {
		builder.overrideProvider(provide).useValue(useValue);
	}
	if (env) {
		// `process.env` already has the `.env` file, which AppModule loads on import.
		const config = new ConfigService({ ...validateEnv(process.env), ...env });
		builder.overrideProvider(ConfigService).useValue(config);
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

/** A test app that allows `limit` failed logins per client address. */
export const createLimitedTestApp = (limit: number) =>
	createTestApp({ env: { LOGIN_FAILURE_LIMIT_PER_IP: limit } });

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

/** Empties every table and the failed-login counts, so each test starts clean. */
export const reset = async (t: TestApp) => {
	const tables = await listTables(t);
	await t.prisma.$executeRawUnsafe(
		`TRUNCATE ${tables.join(", ")} RESTART IDENTITY CASCADE`,
	);
	t.app.get(LoginAttempts).clear();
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
