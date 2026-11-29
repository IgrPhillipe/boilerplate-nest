import { databaseUrlFrom, validateEnv, validateSeedEnv } from "./config";

const valid = {
	PORT: "3001",
	NODE_ENV: "production",
	DB_HOST: "localhost",
	DB_PORT: "5432",
	DB_USER: "postgres",
	DB_PASSWORD: "p@ss word",
	DB_NAME: "app",
	JWT_ACCESS_SECRET: "q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6j7k8",
	JWT_REFRESH_SECRET: "z1x2c3v4b5n6m7q8w9e0r1t2y3u4i5o6p7a8",
	JWT_ACCESS_EXPIRES_IN: "15m",
	JWT_REFRESH_EXPIRES_IN: "7d",
	API_TITLE: "API",
	API_VERSION: "1.0",
	API_DESCRIPTION: "API",
	API_SERVER_URL: "http://localhost:3001",
	API_SERVER_TITLE: "Local",
};

describe("validateEnv", () => {
	it("parses a valid environment", () => {
		const env = validateEnv(valid);

		expect(env.PORT).toBe(3001);
		expect(env.CORS_ORIGINS).toEqual([]);
		expect(env.LOGIN_RATE_LIMIT).toBe(5);
		expect(env.DATABASE_URL).toBe(
			"postgresql://postgres:p%40ss%20word@localhost:5432/app?schema=public",
		);
	});

	it("splits CORS_ORIGINS on commas", () => {
		const env = validateEnv({
			...valid,
			CORS_ORIGINS: "https://a.example.com, https://b.example.com",
		});

		expect(env.CORS_ORIGINS).toEqual([
			"https://a.example.com",
			"https://b.example.com",
		]);
	});

	it("names a missing variable", () => {
		expect(() => validateEnv({ ...valid, DB_HOST: "" })).toThrow(
			/DB_HOST is required/,
		);
	});

	it("requires JWT secrets of at least 32 characters", () => {
		expect(() => validateEnv({ ...valid, JWT_ACCESS_SECRET: "short" })).toThrow(
			/JWT_ACCESS_SECRET must be at least 32 characters/,
		);
	});

	it("requires the access and refresh secrets to differ", () => {
		expect(() =>
			validateEnv({ ...valid, JWT_REFRESH_SECRET: valid.JWT_ACCESS_SECRET }),
		).toThrow(/JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET/);
	});

	it("rejects the .env.example placeholders in production only", () => {
		const placeholders = {
			JWT_ACCESS_SECRET: "change-me-access-secret-at-least-32-characters",
			JWT_REFRESH_SECRET: "change-me-refresh-secret-at-least-32-characters",
		};

		expect(() => validateEnv({ ...valid, ...placeholders })).toThrow(
			/JWT_ACCESS_SECRET is a placeholder/,
		);
		expect(() =>
			validateEnv({ ...valid, ...placeholders, NODE_ENV: "development" }),
		).not.toThrow();
	});
});

describe("validateSeedEnv", () => {
	it("requires a valid admin email and password", () => {
		expect(() =>
			validateSeedEnv({ ...valid, ADMIN_EMAIL: "nope", ADMIN_PASSWORD: "x" }),
		).toThrow(/ADMIN_EMAIL must be an email address[\s\S]*ADMIN_PASSWORD/);
	});
});

describe("databaseUrlFrom", () => {
	it("returns undefined when the database variables are missing", () => {
		expect(databaseUrlFrom({})).toBeUndefined();
	});
});
