import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { JwtService, type JwtSignOptions } from "@nestjs/jwt";
import { parse } from "dotenv";
import { describe, expect, test } from "vitest";

import { buildEnv } from "@/tests/fixtures/env";

import {
	databaseUrlFrom,
	EXAMPLE_ADMIN_PASSWORD,
	validateEnv,
	validateSeedEnv,
} from "./config";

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

	test("trusts no proxy and allows 100 failed logins per address when unset", () => {
		const env = validateEnv(buildEnv());

		expect(env.TRUST_PROXY_HOPS).toBe(0);
		expect(env.LOGIN_FAILURE_LIMIT_PER_IP).toBe(100);
	});

	test.each(["", " "])(
		"trusts no proxy and allows 100 failed logins per address when they are %j",
		(value) => {
			const env = validateEnv(
				buildEnv({
					TRUST_PROXY_HOPS: value,
					LOGIN_FAILURE_LIMIT_PER_IP: value,
				}),
			);

			expect(env.TRUST_PROXY_HOPS).toBe(0);
			expect(env.LOGIN_FAILURE_LIMIT_PER_IP).toBe(100);
		},
	);

	test.each([
		["TRUST_PROXY_HOPS", "-1", "0 or more"],
		["TRUST_PROXY_HOPS", "1.5", "0 or more"],
		["LOGIN_FAILURE_LIMIT_PER_IP", "0", "1 or more"],
		["LOGIN_FAILURE_LIMIT_PER_IP", "1.5", "1 or more"],
	])("says what is allowed when %s is %s", (name, value, allowed) => {
		const env = buildEnv({ [name]: value });

		expect(() => validateEnv(env)).toThrow(
			`${name} must be a whole number, ${allowed}`,
		);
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

describe("a database URL that can't be parsed", () => {
	const password = "s3cret-password";

	test.each([
		["DB_PORT", "70000"],
		["DB_HOST", "bad host"],
		["DB_HOST", "/var/run/postgresql"],
		["DB_HOST", "db.example.com/other"],
		["DB_HOST", "db.example.com:6543"],
		["DB_HOST", "one,two"],
		["DB_HOST", "[::1]"],
		["DB_HOST", "fe80::1%en0"],
	])("names %s, without the password, when it is %j", (name, value) => {
		const source = buildEnv({ DB_PASSWORD: password, [name]: value });

		for (const resolveEnv of [validateEnv, databaseUrlFrom]) {
			expect(() => resolveEnv(source)).toThrow(new RegExp(`${name} must`));
			expect(() => resolveEnv(source)).not.toThrow(password);
		}
	});

	test.each([
		`postgresql://app:${password}@db.example.com:70000/app`,
		`postgresql://app:${password}@bad host/app`,
		`postgresql://app:${password}@one:5432,two:5432/app`,
		`postgresql://app:${password}@one,two/app`,
		`postgresql://app:${password}@/app?host=/var/run/postgresql`,
		`postgresql://app:${password}@db.example.com/app#1`,
	])("names DATABASE_URL, without the password, when it is %j", (url) => {
		const source = withoutParts({ DATABASE_URL: url });

		for (const resolveEnv of [validateEnv, databaseUrlFrom]) {
			expect(() => resolveEnv(source)).toThrow(/DATABASE_URL must be/);
			expect(() => resolveEnv(source)).not.toThrow(password);
		}
	});

	test("accepts an IPv6 address in DB_HOST, in brackets in the URL", () => {
		const env = validateEnv(buildEnv({ DB_HOST: "::1" }));

		expect(new URL(env.DATABASE_URL).host).toBe("[::1]:5432");
	});
});

describe("DB_NAME", () => {
	test.each([
		"my app",
		"50%",
		"café",
		"a&b=c+d;e@f,g:h$i",
		"a'b\"c\\d",
		"a[1]<2>|^`{}",
	])("reaches the app and the CLI as %j", (name) => {
		const source = buildEnv({ DB_NAME: name });

		for (const url of [
			validateEnv(source).DATABASE_URL,
			databaseUrlFrom(source) ?? "",
		]) {
			// `decodeURI` is how `pg` reads it.
			expect(decodeURI(new URL(url).pathname)).toBe(`/${name}`);
		}
	});

	test.each(["app#1_e2e", "app?x_e2e", "app/x_e2e", ".", ".."])(
		"is refused, so that it never means another database, when it is %j",
		(name) => {
			const source = buildEnv({ DB_NAME: name });

			expect(() => validateEnv(source)).toThrow(/DB_NAME must be/);
			expect(() => databaseUrlFrom(source)).toThrow(/DB_NAME must be/);
		},
	);
});

describe("the database name of DATABASE_URL", () => {
	const server = "postgresql://app:s3cret-password@db.example.com";

	test.each([
		"",
		"/",
		"/app/",
		"/app/other",
		"/app%2Fother",
		"/app%231",
		"/app%3F",
		"/a%26b",
		"/a%zz",
		"?schema=public",
	])("is refused when the URL ends in %j", (end) => {
		const source = withoutParts({ DATABASE_URL: `${server}${end}` });

		expect(() => validateEnv(source)).toThrow(/DATABASE_URL must name/);
		expect(() => validateEnv(source)).not.toThrow("s3cret-password");
		expect(() => databaseUrlFrom(source)).toThrow(/DATABASE_URL must name/);
	});

	test.each(["/my%20app", "/a&b@c", "/caf%C3%A9"])(
		"is accepted when the URL ends in %j",
		(end) => {
			const source = withoutParts({ DATABASE_URL: `${server}${end}` });

			expect(() => validateEnv(source)).not.toThrow();
		},
	);
});

describe("an invalid variable", () => {
	const admin = {
		ADMIN_EMAIL: "admin@example.com",
		ADMIN_PASSWORD: "a-real-password",
	};

	test.each([
		["PORT", "70000"],
		["NODE_ENV", "staging"],
		["DB_HOST", "bad host"],
		["DB_PORT", "not-a-port"],
		["DB_USER", "\t\t"],
		["DB_PASSWORD", "\t\t"],
		["DB_NAME", "app#1"],
		["DATABASE_URL", "mysql://app:secret@localhost/app"],
		["DB_SSL_MODE", "required"],
		["DB_SSL_CA", "./missing.pem"],
		["JWT_ACCESS_SECRET", "too-short-secret"],
		["JWT_REFRESH_SECRET", "too-short-secret"],
		["JWT_ACCESS_EXPIRES_IN", "soon"],
		["JWT_REFRESH_EXPIRES_IN", "later"],
		["TRUST_PROXY_HOPS", "-7"],
		["TRUST_PROXY_HOPS", "1.5"],
		["TRUST_PROXY_HOPS", "true"],
		["LOGIN_FAILURE_LIMIT_PER_IP", "2.5"],
		["LOGIN_FAILURE_LIMIT_PER_IP", "-7"],
	])("is named by the app, without its value: %s=%j", (name, value) => {
		// `verify-full`, or `DB_SSL_CA` is refused for coming without it.
		const source = buildEnv({ DB_SSL_MODE: "verify-full", [name]: value });
		const named = new RegExp(`at ${name}\\b`);

		expect(() => validateEnv(source)).toThrow(named);
		expect(() => validateEnv(source)).not.toThrow(value);
	});

	test.each([
		["NODE_ENV", "staging"],
		["ADMIN_EMAIL", "not-an-email"],
		["ADMIN_PASSWORD", "kq7#x"],
	])("is named by the seed, without its value: %s=%j", (name, value) => {
		const source = buildEnv({ ...admin, [name]: value });
		const named = new RegExp(`at ${name}\\b`);

		expect(() => validateSeedEnv(source)).toThrow(named);
		expect(() => validateSeedEnv(source)).not.toThrow(value);
	});
});

const LIFETIMES = ["JWT_ACCESS_EXPIRES_IN", "JWT_REFRESH_EXPIRES_IN"] as const;

/** `buildEnv` without any `DB_*` variable. */
const withoutParts = (overrides: Record<string, string>) =>
	Object.fromEntries(
		Object.entries(buildEnv(overrides)).filter(
			([name]) => !/^DB_(HOST|PORT|USER|PASSWORD|NAME)$/.test(name),
		),
	);

const URL_FROM_ENV = "postgresql://app:secret@db.example.com:6543/app";

const sslParams = (url: string) =>
	Object.fromEntries(new URL(url).searchParams);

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

describe("DATABASE_URL", () => {
	test("is used as given, and the DB_* variables aren't required", () => {
		const source = withoutParts({ DATABASE_URL: URL_FROM_ENV });

		const env = validateEnv(source);

		expect(env.DATABASE_URL).toBe(URL_FROM_ENV);
		expect(databaseUrlFrom(source)).toBe(URL_FROM_ENV);
		expect(
			validateSeedEnv({
				...source,
				ADMIN_EMAIL: "admin@example.com",
				ADMIN_PASSWORD: "a-real-password",
			}).DATABASE_URL,
		).toBe(URL_FROM_ENV);
	});

	test("wins over the DB_* variables", () => {
		const env = validateEnv(buildEnv({ DATABASE_URL: URL_FROM_ENV }));

		expect(env.DATABASE_URL).toBe(URL_FROM_ENV);
	});

	test("is built from the DB_* variables when empty", () => {
		const env = validateEnv(buildEnv({ DATABASE_URL: "" }));

		expect(env.DATABASE_URL).toContain("@localhost:5432/app");
	});

	test.each([
		"localhost:5432/app",
		"mysql://app:secret@localhost/app",
		"postgresql://app:p#ss@localhost/app",
	])("is named, without its value, when it is %j", (value) => {
		const source = withoutParts({ DATABASE_URL: value });

		expect(() => validateEnv(source)).toThrow(/DATABASE_URL must be/);
		expect(() => validateEnv(source)).not.toThrow(value);
		expect(() => databaseUrlFrom(source)).toThrow(/DATABASE_URL must be/);
	});

	test("reports the other problems along with the missing DB_* variables", () => {
		const env = withoutParts({ JWT_ACCESS_EXPIRES_IN: "soon" });

		expect(() => validateEnv(env)).toThrow(
			/JWT_ACCESS_EXPIRES_IN[\s\S]*DB_HOST is required/,
		);
	});
});

describe("database SSL", () => {
	const ca = resolve("package.json");

	test.each([
		["DATABASE_URL", withoutParts({ DATABASE_URL: URL_FROM_ENV })],
		["DB_*", buildEnv()],
	])(
		"checks the certificate with DB_SSL_MODE=verify-full, with %s",
		(_, base) => {
			const source = { ...base, DB_SSL_MODE: "verify-full" };

			const app = validateEnv(source).DATABASE_URL;
			const cli = databaseUrlFrom(source) ?? "";

			expect(sslParams(app)).toMatchObject({ sslmode: "verify-full" });
			expect(sslParams(cli)).toMatchObject({
				sslmode: "require",
				sslaccept: "strict",
			});
		},
	);

	test("passes DB_SSL_CA to pg as sslrootcert and to the CLI as sslcert", () => {
		const source = buildEnv({
			DB_SSL_MODE: "verify-full",
			DB_SSL_CA: "package.json",
		});

		const app = validateEnv(source).DATABASE_URL;
		const cli = databaseUrlFrom(source) ?? "";

		expect(sslParams(app)).toMatchObject({ sslrootcert: ca });
		expect(sslParams(cli)).toMatchObject({ sslcert: ca });
	});

	test("replaces the SSL settings of the URL with DB_SSL_MODE", () => {
		const source = withoutParts({
			DATABASE_URL: `${URL_FROM_ENV}?schema=app&sslmode=require&sslaccept=strict&ssl=true&sslnegotiation=direct`,
			DB_SSL_MODE: "disable",
		});

		const app = validateEnv(source).DATABASE_URL;

		expect(sslParams(app)).toEqual({ schema: "app", sslmode: "disable" });
		expect(databaseUrlFrom(source)).toBe(app);
	});

	test("turns the check off in both when DB_SSL_MODE says no-verify", () => {
		const source = buildEnv({ DB_SSL_MODE: "no-verify" });

		const app = validateEnv(source).DATABASE_URL;
		const cli = databaseUrlFrom(source) ?? "";

		expect(sslParams(app)).toMatchObject({ sslmode: "no-verify" });
		expect(sslParams(cli)).toMatchObject({
			sslmode: "require",
			sslaccept: "accept_invalid_certs",
		});
	});

	test.each([
		"sslmode=require",
		"sslmode=prefer",
		"sslmode=verify-ca",
		"sslmode=verify-full",
		"ssl=true",
		"sslrootcert=/ca.pem",
		"sslnegotiation=direct",
	])("a URL with %s is checked by the CLI too", (query) => {
		const source = withoutParts({
			DATABASE_URL: `${URL_FROM_ENV}?${query}`,
		});

		const cli = databaseUrlFrom(source) ?? "";

		expect(sslParams(cli)).toMatchObject({
			sslmode: "require",
			sslaccept: "strict",
		});
	});

	test("spells sslmode=require as verify-full for the app", () => {
		const env = validateEnv(
			withoutParts({ DATABASE_URL: `${URL_FROM_ENV}?sslmode=require` }),
		);

		expect(sslParams(env.DATABASE_URL)).toEqual({ sslmode: "verify-full" });
	});

	test("checks the certificate even when the URL asks for libpq semantics", () => {
		const url = `${URL_FROM_ENV}?uselibpqcompat=true&sslmode=require`;
		const source = withoutParts({ DATABASE_URL: url });

		const app = validateEnv(source).DATABASE_URL;
		const cli = databaseUrlFrom(source) ?? "";

		expect(sslParams(app)).toMatchObject({ sslmode: "verify-full" });
		expect(sslParams(cli)).toMatchObject({ sslaccept: "strict" });
	});

	test.each([
		["studio"],
		["--config", "prisma.config.ts", "studio", "--port", "5555"],
	])("gives Prisma Studio its own spelling, run as %s %s", (...args) => {
		const source = buildEnv({ DB_SSL_MODE: "verify-full" });

		const url = databaseUrlFrom(source, args) ?? "";

		expect(sslParams(url)).toMatchObject({ sslmode: "verify-full" });
		expect(sslParams(url)).not.toHaveProperty("sslaccept");
	});

	test.each([
		["DB_SSL_MODE=no-verify", { DB_SSL_MODE: "no-verify" }, "require"],
		["DB_SSL_MODE=disable", { DB_SSL_MODE: "disable" }, "disable"],
	])("tells Studio the same with %s", (_, overrides, sslmode) => {
		const url = databaseUrlFrom(buildEnv(overrides), ["studio"]) ?? "";

		expect(sslParams(url)).toMatchObject({ sslmode });
	});

	test("tells Studio to check the certificate with sslnegotiation=direct", () => {
		const source = withoutParts({
			DATABASE_URL: `${URL_FROM_ENV}?sslnegotiation=direct&uselibpqcompat=true`,
		});

		const url = databaseUrlFrom(source, ["studio"]) ?? "";

		expect(sslParams(url)).toEqual({ sslmode: "verify-full" });
	});

	test.each([
		[["migrate", "dev", "--name", "studio"]],
		[["--config", "studio", "migrate", "deploy"]],
	])("gives the other commands the engine's spelling: %j", (args) => {
		const source = buildEnv({ DB_SSL_MODE: "verify-full" });

		const url = databaseUrlFrom(source, args) ?? "";

		expect(sslParams(url)).toMatchObject({ sslaccept: "strict" });
	});

	test.each([
		["DB_SSL_MODE", { DB_SSL_MODE: "require" }],
		["DB_SSL_CA", { DB_SSL_MODE: "verify-full", DB_SSL_CA: "./missing.pem" }],
		["DB_SSL_CA", { DB_SSL_CA: "package.json" }],
		["DB_SSL_CA", { DB_SSL_MODE: "no-verify", DB_SSL_CA: "package.json" }],
	])("names %s when it is invalid: %o", (name, overrides) => {
		const source = buildEnv(overrides);

		expect(() => validateEnv(source)).toThrow(new RegExp(name));
		expect(() => databaseUrlFrom(source)).toThrow(new RegExp(name));
	});
});

describe("validateSeedEnv", () => {
	const seedEnv = (overrides: Record<string, string>) =>
		buildEnv({
			ADMIN_EMAIL: "admin@example.com",
			ADMIN_PASSWORD: EXAMPLE_ADMIN_PASSWORD,
			...overrides,
		});

	test("knows the admin password of .env.example", () => {
		const example = parse(readFileSync(".env.example"));

		expect(example.ADMIN_PASSWORD).toBe(EXAMPLE_ADMIN_PASSWORD);
	});

	test.each(["production", ""])(
		"refuses the example password when NODE_ENV is %j",
		(NODE_ENV) => {
			const env = seedEnv({ NODE_ENV });

			expect(() => validateSeedEnv(env)).toThrow(
				/ADMIN_PASSWORD is the one in .env.example/,
			);
		},
	);

	test("refuses the example password when NODE_ENV is missing", () => {
		const { NODE_ENV: _, ...env } = seedEnv({});

		expect(() => validateSeedEnv(env)).toThrow(/ADMIN_PASSWORD/);
	});

	test.each(["development", "test"])(
		"accepts the example password when NODE_ENV is %s",
		(NODE_ENV) => {
			const env = seedEnv({ NODE_ENV });

			expect(() => validateSeedEnv(env)).not.toThrow();
		},
	);

	test("accepts another password in production", () => {
		const env = seedEnv({
			NODE_ENV: "production",
			ADMIN_PASSWORD: "a-real-password",
		});

		expect(() => validateSeedEnv(env)).not.toThrow();
	});

	test("names NODE_ENV when it is none of the three", () => {
		const env = seedEnv({ NODE_ENV: "prod" });

		expect(() => validateSeedEnv(env)).toThrow(/NODE_ENV must be/);
	});

	test("names both variables when the admin email and password are invalid", () => {
		const env = buildEnv({ ADMIN_EMAIL: "nope", ADMIN_PASSWORD: "x" });

		expect(() => validateSeedEnv(env)).toThrow(
			/ADMIN_EMAIL must be an email address[\s\S]*ADMIN_PASSWORD/,
		);
	});
});

describe("databaseUrlFrom", () => {
	test("returns undefined when the database variables are missing", () => {
		const url = databaseUrlFrom({ DB_HOST: "localhost" });

		expect(url).toBeUndefined();
	});
});
