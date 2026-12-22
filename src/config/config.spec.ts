import { describe, expect, test } from "vitest";

import { validateEnv } from "./config";

const VALID = {
	PORT: "3001",
	NODE_ENV: "production",
	DATABASE_URL: "postgresql://app:fixture-password@localhost:5432/app",
	JWT_ACCESS_SECRET: "a".repeat(32),
	JWT_REFRESH_SECRET: "b".repeat(32),
	JWT_ACCESS_EXPIRES_IN: "15m",
	JWT_REFRESH_EXPIRES_IN: "7d",
};

const messageOf = (overrides: Record<string, string | undefined>) => {
	try {
		validateEnv({ ...VALID, ...overrides });
		return "valid";
	} catch (error) {
		return String(error);
	}
};

describe("validateEnv", () => {
	test("accepts a complete environment", () => {
		expect(messageOf({})).toBe("valid");
	});

	test.each([
		["JWT_ACCESS_SECRET", undefined, "JWT_ACCESS_SECRET is required"],
		["DATABASE_URL", undefined, "DB_HOST is required"],
		["DATABASE_URL", "mysql://app:hunter2@db/app", "must be a postgresql://"],
		["JWT_REFRESH_SECRET", "hunter2", "must be at least 32 characters"],
		["JWT_REFRESH_SECRET", VALID.JWT_ACCESS_SECRET, "must differ from"],
		[
			"JWT_ACCESS_SECRET",
			"change-me-access-secret-at-least-32-characters",
			"placeholder",
		],
	])(
		"refuses %s=%s in production, and never prints the value",
		(name, value, problem) => {
			const message = messageOf({ [name]: value });

			expect(message).toContain(problem);
			expect(message).not.toMatch(/hunter2|aaaa|change-me/);
		},
	);
});
