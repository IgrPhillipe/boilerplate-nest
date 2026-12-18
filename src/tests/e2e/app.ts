import { PrismaService } from "@infra/prisma/prisma.service";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
	getOptionsToken,
	getStorageToken,
	type ThrottlerStorageService,
} from "@nestjs/throttler";
import { createUser, TEST_PASSWORD } from "@tests/fixtures/users";
import request from "supertest";
import type { App } from "supertest/types";

import { AppModule } from "../../app.module";
import { configureApp } from "../../app.setup";

type TestAppOptions = {
	/** Login attempts per IP before 429; the e2e project sets a high default. */
	loginRateLimit?: number;
};

/** Boots the real AppModule, with the same setup as `main.ts`, against the test database. */
export const createTestApp = async ({
	loginRateLimit,
}: TestAppOptions = {}) => {
	const builder = Test.createTestingModule({ imports: [AppModule] });
	if (loginRateLimit !== undefined) {
		builder
			.overrideProvider(getOptionsToken())
			.useValue([{ name: "login", ttl: 60_000, limit: loginRateLimit }]);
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

/** Empties the database and the rate-limit counters, so each test starts clean. */
export const reset = async (t: TestApp) => {
	await t.prisma.user.deleteMany();
	t.app.get<ThrottlerStorageService>(getStorageToken()).storage.clear();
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
