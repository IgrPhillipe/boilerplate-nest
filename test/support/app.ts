import { PrismaService } from "@infra/prisma/prisma.service";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { hash } from "@node-rs/argon2";
import request from "supertest";
import type { App } from "supertest/types";

import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/app.setup";

export type TestApp = {
	app: INestApplication<App>;
	prisma: PrismaService;
	close: () => Promise<void>;
};

export const createTestApp = async (): Promise<TestApp> => {
	const moduleRef = await Test.createTestingModule({
		imports: [AppModule],
	}).compile();

	const app = configureApp(
		moduleRef.createNestApplication<INestApplication<App>>(),
	);
	await app.init();

	return {
		app,
		prisma: app.get(PrismaService),
		close: () => app.close(),
	};
};

export const resetDatabase = async (prisma: PrismaService) => {
	await prisma.user.deleteMany();
};

export const PASSWORD = "S3cret!password";

export const createUser = async (
	prisma: PrismaService,
	data: { email: string; role?: "USER" | "ADMIN"; name?: string },
) =>
	prisma.user.create({
		data: { ...data, password: await hash(PASSWORD) },
	});

export const login = async (
	app: INestApplication<App>,
	email: string,
	password = PASSWORD,
) => {
	const response = await request(app.getHttpServer())
		.post("/auth/login")
		.send({ email, password })
		.expect(200);

	return response.body as { accessToken: string; refreshToken: string };
};
