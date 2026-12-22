import { ConfigService } from "@nestjs/config";
import { beforeEach, describe, expect, test } from "vitest";

import type { Env } from "@/config";

import { LOGIN_FAILURE_LIMIT, LoginAttempts } from "./login-attempts.service";

const ADA = { email: "ada@example.com", address: "10.0.0.1" };
const BLOCKED = { code: "TOO_MANY_REQUESTS" };

const succeed = () => Promise.resolve("ada");
const fail = () => Promise.resolve(null);
const breakDown = () => Promise.reject(new Error("database down"));

describe("LoginAttempts", () => {
	let attempts: LoginAttempts;

	beforeEach(() => {
		attempts = new LoginAttempts(
			new ConfigService<Env, true>({ LOGIN_FAILURE_LIMIT_PER_IP: 30 }),
		);
	});

	const repeat = (
		verify: () => Promise<string | null>,
		attempt: { email: string; address: string | undefined } = ADA,
	) =>
		Promise.allSettled(
			Array.from({ length: LOGIN_FAILURE_LIMIT }, () =>
				attempts.run(attempt, verify),
			),
		);

	test("returns what the check returns", async () => {
		expect(await attempts.run(ADA, succeed)).toBe("ada");
		expect(await attempts.run(ADA, fail)).toBeNull();
	});

	test("refuses an attempt past the limit while the others are being checked", async () => {
		const pending = () => new Promise<null>(() => undefined);
		void repeat(pending);

		await expect(attempts.run(ADA, succeed)).rejects.toMatchObject({
			...BLOCKED,
			headers: { "Retry-After": "1" },
		});
	});

	test("counts no failure, and holds no place, when the check throws", async () => {
		await repeat(breakDown);

		expect(await attempts.run(ADA, succeed)).toBe("ada");
	});

	test("limits clients whose address is unknown", async () => {
		await repeat(fail, { ...ADA, address: undefined });

		await expect(
			attempts.run({ ...ADA, address: undefined }, succeed),
		).rejects.toMatchObject(BLOCKED);
	});

	test("keeps the same email of another address open", async () => {
		await repeat(fail);

		const elsewhere = attempts.run({ ...ADA, address: "10.0.0.2" }, succeed);

		await expect(attempts.run(ADA, succeed)).rejects.toMatchObject(BLOCKED);
		expect(await elsewhere).toBe("ada");
	});
});
