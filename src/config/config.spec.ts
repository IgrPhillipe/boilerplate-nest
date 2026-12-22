import { JwtService, type JwtSignOptions } from "@nestjs/jwt";
import { describe, expect, test } from "vitest";

import { buildEnv } from "@/tests/fixtures/env";

import { databaseUrlFrom, validateEnv, validateSeedEnv } from "./config";

const PLACEHOLDER_SECRETS = {
	JWT_ACCESS_SECRET: "change-me-access-secret-at-least-32-characters",
	JWT_REFRESH_SECRET: "change-me-refresh-secret-at-least-32-characters",
};

describe("validateEnv", () => {
	test("encodes the database password in DATABASE_URL", () => {
		const env = validateEnv(buildEnv({ DB_PASSWORD: "p@ss word" }));

		expect(env.DATABASE_URL).toBe(
			"postgresql://postgres:p%40ss%20word@localhost:5432/app?schema=public",
		);
	});

	test("allows 5 login attempts when LOGIN_RATE_LIMIT is unset", () => {
		const env = validateEnv(buildEnv());

		expect(env.LOGIN_RATE_LIMIT).toBe(5);
	});

	test("allows no CORS origin when CORS_ORIGINS is unset", () => {
		const env = validateEnv(buildEnv());

		expect(env.CORS_ORIGINS).toEqual([]);
	});

	test("splits CORS_ORIGINS into a trimmed list when it holds several origins", () => {
		const env = validateEnv(
			buildEnv({
				CORS_ORIGINS: "https://a.example.com, https://b.example.com",
			}),
		);

		expect(env.CORS_ORIGINS).toEqual([
			"https://a.example.com",
			"https://b.example.com",
		]);
	});

	test("names the variable when a required one is empty", () => {
		const env = buildEnv({ DB_HOST: "" });

		expect(() => validateEnv(env)).toThrow(/DB_HOST is required/);
	});

	test("rejects a JWT secret shorter than 32 characters", () => {
		const env = buildEnv({ JWT_ACCESS_SECRET: "short" });

		expect(() => validateEnv(env)).toThrow(
			/JWT_ACCESS_SECRET must be at least 32 characters/,
		);
	});

	test("rejects a refresh secret equal to the access secret", () => {
		const env = buildEnv({ JWT_REFRESH_SECRET: "a".repeat(32) });

		expect(() => validateEnv(env)).toThrow(
			/JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET/,
		);
	});

	test("rejects the .env.example secrets when NODE_ENV is production", () => {
		const env = buildEnv({ ...PLACEHOLDER_SECRETS, NODE_ENV: "production" });

		expect(() => validateEnv(env)).toThrow(
			/JWT_ACCESS_SECRET is a placeholder/,
		);
	});

	test("accepts the .env.example secrets when NODE_ENV is development", () => {
		const env = buildEnv({ ...PLACEHOLDER_SECRETS, NODE_ENV: "development" });

		expect(() => validateEnv(env)).not.toThrow();
	});
});

const LIFETIMES = ["JWT_ACCESS_EXPIRES_IN", "JWT_REFRESH_EXPIRES_IN"] as const;

describe.each(LIFETIMES)("%s", (name) => {
	test.each([
		"",
		"soon",
		"15 parsecs",
		"900",
		"0",
		"0s",
		"0.5s",
		"500ms",
		"-15m",
		"1h30m",
		"m",
	])("stops the start and is named when it is %j", (value) => {
		const env = buildEnv({ [name]: value });

		expect(() => validateEnv(env)).toThrow(new RegExp(name));
	});

	test.each([
		"1s",
		"1000ms",
		"900s",
		"15m",
		"15 minutes",
		"12H",
		"7d",
		"1.5h",
		".5d",
		"2 weeks",
		"1y",
	])("accepts %j, which jsonwebtoken turns into a later expiry", (value) => {
		const env = validateEnv(buildEnv({ [name]: value }));
		const jwt = new JwtService();

		const token = jwt.sign(
			{},
			{
				secret: env.JWT_ACCESS_SECRET,
				expiresIn: env[name] as JwtSignOptions["expiresIn"],
			},
		);

		const { iat, exp } = jwt.decode<{ iat: number; exp: number }>(token);
		expect(exp).toBeGreaterThan(iat);
	});
});

describe("API variables", () => {
	test("have defaults, with PORT in the server URL, when unset or empty", () => {
		const env = validateEnv({
			...buildEnv({ PORT: "4000" }),
			API_TITLE: "",
			API_VERSION: "",
			API_DESCRIPTION: "",
			API_SERVER_URL: "",
			API_SERVER_TITLE: "",
		});

		expect(env).toMatchObject({
			API_TITLE: "API",
			API_VERSION: "1.0",
			API_DESCRIPTION: "API description",
			API_SERVER_URL: "http://localhost:4000",
			API_SERVER_TITLE: "Local API",
		});
	});

	test("keep the value given", () => {
		const env = validateEnv(buildEnv({ API_TITLE: "Orders" }));

		expect(env.API_TITLE).toBe("Orders");
	});
});

describe("validateSeedEnv", () => {
	test("names both variables when the admin email and password are invalid", () => {
		const env = buildEnv({ ADMIN_EMAIL: "nope", ADMIN_PASSWORD: "x" });

		expect(() => validateSeedEnv(env)).toThrow(
			/ADMIN_EMAIL must be an email address[\s\S]*ADMIN_PASSWORD/,
		);
	});
});

describe("databaseUrlFrom", () => {
	test("returns undefined when the database variables are missing", () => {
		const url = databaseUrlFrom({});

		expect(url).toBeUndefined();
	});
});
