import { PARAMS_PROVIDER_TOKEN } from "nestjs-pino";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { buildLoggerOptions } from "@/app.logger";
import { createUser, TEST_PASSWORD } from "@/tests/fixtures/users";

import { createTestApp, login, reset, type TestApp } from "./app";

const WRONG_PASSWORD = "Wrong-password-1";

// In a file of its own: nestjs-pino keeps the logger of the first app a process starts.
describe("Request log", () => {
	const lines: string[] = [];
	let t: TestApp;

	beforeAll(async () => {
		const { pinoHttp } = buildLoggerOptions("production");
		const stream = { write: (line: string) => lines.push(line) };
		t = await createTestApp({
			override: [
				{
					provide: PARAMS_PROVIDER_TOKEN,
					useValue: { pinoHttp: [pinoHttp, stream] },
				},
			],
		});
		await reset(t);
	});
	afterAll(() => t.close());

	test("leaves out every password, hash and token when credentials change", async () => {
		await createUser(t.prisma, { email: "admin@example.com", role: "ADMIN" });
		const user = await createUser(t.prisma, { email: "user@example.com" });
		const admin = await login(t, "admin@example.com");
		const own = await login(t, "user@example.com");
		const patch = (path: string, token: string, body: object) =>
			t.api().patch(path).auth(token, { type: "bearer" }).send(body);

		await patch("/users/me/email", own.accessToken, {
			currentPassword: WRONG_PASSWORD,
			email: "renamed@example.com",
		}).expect(400);
		await patch("/users/me/email", own.accessToken, {
			currentPassword: TEST_PASSWORD,
			email: "renamed@example.com",
		}).expect(200);
		await patch("/users/me/password", own.accessToken, {
			currentPassword: TEST_PASSWORD,
			newPassword: "Fixture-password-2",
		}).expect(204);
		await patch(`/users/${user.id}/password`, admin.accessToken, {
			password: "Fixture-password-3",
		}).expect(204);

		const log = lines.join("");
		expect(log).toContain("/users/me/email");
		expect(log).toContain("/users/me/password");
		expect(log).toContain(`/users/${user.id}/password`);
		for (const secret of [
			WRONG_PASSWORD,
			"Fixture-password",
			"$argon2",
			own.accessToken,
			own.refreshToken,
			admin.accessToken,
			admin.refreshToken,
		]) {
			expect(log).not.toContain(secret);
		}
	});
});
