import { existsSync, readFileSync } from "node:fs";
import { isIP, isIPv6 } from "node:net";
import { resolve } from "node:path";
import tls from "node:tls";

import { z } from "zod";

const required = (name: string) =>
	z
		.string({ error: `${name} is required` })
		.trim()
		.min(1, `${name} is required`);

const port = (name: string) => {
	const error = `${name} must be a port number`;
	return z.coerce
		.number({ error })
		.int(error)
		.positive(error)
		.max(65_535, error);
};

/** A host as a URL writes it: an IPv6 address goes in brackets. */
const urlHost = (host: string) => (isIPv6(host) ? `[${host}]` : host);

/** One host name or IP address: not a socket path, a list or `host:port`. */
const isHost = (host: string) =>
	(isIPv6(host) || !/[/\\?#@:,%[\]]/.test(host)) &&
	URL.canParse(`postgresql://user@${urlHost(host)}`);

/** Secrets that look copied from `.env.example` or docs. Rejected in production. */
const PLACEHOLDER_SECRET = /change[-_ ]?me|your[-_ ]|placeholder|example/i;

const jwtSecret = (name: string) =>
	required(name).min(32, `${name} must be at least 32 characters`);

const optional = z
	.string()
	.optional()
	.transform((value) => value?.trim() || undefined);

/** An optional whole number of at least `min`; empty or unset gives `fallback`. */
const wholeNumber = (
	name: string,
	{ min, fallback }: { min: number; fallback: number },
) => {
	const error = `${name} must be a whole number, ${min} or more`;
	return optional
		.transform((value) => Number(value ?? fallback))
		.pipe(z.number({ error }).int(error).min(min, error));
};

const DURATION =
	/^(\d*\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)$/i;

const UNIT_MS: Record<string, number> = {
	s: 1000,
	m: 60_000,
	h: 3_600_000,
	d: 86_400_000,
	w: 604_800_000,
	y: 31_557_600_000,
};

/**
 * A token lifetime in the format of `ms`, which `jsonwebtoken` uses. The unit is
 * required: there a bare number in a string means milliseconds, not seconds.
 * Under one second the token is born expired, since `exp` counts whole seconds.
 */
const isDuration = (value: string) => {
	const match = value.length <= 100 ? DURATION.exec(value) : null;
	if (!match) return false;

	const [, amount = "", unit = ""] = match;
	const unitMs = /^(ms|msec|mill)/i.test(unit)
		? 1
		: (UNIT_MS[unit.charAt(0).toLowerCase()] ?? 0);

	return Number(amount) * unitMs >= 1000;
};

const duration = (name: string) =>
	required(name).refine(
		isDuration,
		`${name} must be a duration of at least 1 second with a unit, such as 900s, 15m or 7d`,
	);

const isSet = (value: unknown) =>
	typeof value === "string" && value.trim() !== "";

/**
 * A name `pg` and Prisma's engine read alike in a URL: `#`, `?` and `/` can't
 * be written there for both, and a `.` or `..` segment is dropped.
 */
const isDatabaseName = (name: string) => !/[#?/]|^\.{0,2}$/.test(name);

const isPostgresUrl = (value: string) => {
	if (!URL.canParse(value) || value.includes("#")) return false;

	const { protocol, hostname } = new URL(value);
	return (
		["postgres:", "postgresql:"].includes(protocol) && !hostname.includes(",")
	);
};

/**
 * Whether a URL names a database, the same one for `pg`, which keeps `%26` and
 * the like, and for Prisma's engine, which decodes it.
 */
const namesDatabase = (url: string) => {
	const path = new URL(url).pathname.slice(1);
	try {
		const name = decodeURIComponent(path);
		return decodeURI(path) === name && isDatabaseName(name);
	} catch {
		return false;
	}
};

const sslSchema = z.object({
	DB_SSL_MODE: optional.pipe(
		z
			.enum(["disable", "verify-full", "no-verify"], {
				error: "DB_SSL_MODE must be disable, verify-full or no-verify",
			})
			.optional(),
	),
	DB_SSL_CA: optional.pipe(
		z
			.string()
			.transform((path) => resolve(path))
			.refine(existsSync, "DB_SSL_CA must be the path of a certificate file")
			.optional(),
	),
});

const urlSchema = sslSchema.extend({
	DATABASE_URL: z
		.string()
		.trim()
		.refine(isPostgresUrl, {
			error:
				'DATABASE_URL must be a postgresql:// URL with one host, no "#", and special characters in the user and password percent-encoded; host lists and unix sockets written with an empty host are not supported',
			// The next check parses it.
			abort: true,
		})
		.refine(
			namesDatabase,
			'DATABASE_URL must name a database, without "#", "?" or "/" in the name, and with "@", "&", "+" and the like written as they are',
		),
});

const PART_NAMES = [
	"DB_HOST",
	"DB_PORT",
	"DB_USER",
	"DB_PASSWORD",
	"DB_NAME",
] as const;

const partsSchema = sslSchema.extend({
	DB_HOST: required("DB_HOST").refine(
		isHost,
		"DB_HOST must be one host name or IP address; unix sockets and host lists are not supported",
	),
	DB_PORT: port("DB_PORT"),
	DB_USER: required("DB_USER"),
	DB_PASSWORD: required("DB_PASSWORD"),
	DB_NAME: required("DB_NAME").refine(
		isDatabaseName,
		'DB_NAME must be a database name without "#", "?" or "/"',
	),
});

const toDatabaseUrl = (db: z.output<typeof partsSchema>) =>
	`postgresql://${encodeURIComponent(db.DB_USER)}:${encodeURIComponent(db.DB_PASSWORD)}@${urlHost(db.DB_HOST)}:${db.DB_PORT}/${encodeURI(db.DB_NAME)}?schema=public`;

/** Whether the SSL settings of a URL ask `pg` to connect with SSL. */
const asksForSsl = (params: URLSearchParams) =>
	params.has("sslmode") ||
	params.has("sslrootcert") ||
	params.get("sslnegotiation") === "direct" ||
	["true", "1"].includes(params.get("ssl") ?? "");

/**
 * The URL `pg` connects with. `DB_SSL_MODE` replaces the SSL settings of the
 * URL. Otherwise they stay, with `require`, `prefer` and `verify-ca` spelled
 * `verify-full`: `pg` checks the certificate for them today, and its next major
 * version won't.
 */
const withSslMode = ({
	url,
	mode,
	ca,
}: {
	url: string;
	mode?: string;
	ca?: string;
}) => {
	const parsed = new URL(url);
	const params = parsed.searchParams;
	const isAlias = ["require", "prefer", "verify-ca"].includes(
		params.get("sslmode") ?? "",
	);
	if (!mode && !isAlias) return url;

	if (mode) {
		for (const name of [
			"ssl",
			"sslaccept",
			"sslnegotiation",
			"sslrootcert",
			"uselibpqcompat",
		]) {
			params.delete(name);
		}
	}
	params.set("sslmode", mode ?? "verify-full");
	if (ca) params.set("sslrootcert", ca);

	return parsed.toString();
};

/**
 * The same connection for Prisma Studio, which runs on `postgres`, not on the
 * engine: it checks the certificate only for `verify-full`, `require` is its
 * no-verify, and it reads no CA file, so the CA is trusted by the whole process.
 * For an IP address it gives Node no name, and Node would check `localhost`.
 */
const toStudioUrl = (url: string) => {
	const parsed = new URL(url);
	const params = parsed.searchParams;
	const mode = params.get("sslmode");
	if (!asksForSsl(params) || mode === "disable") return url;

	const ca = params.get("sslrootcert");
	if (ca) tls.setDefaultCACertificates([readFileSync(ca, "utf8")]);
	const { hostname } = parsed;
	if (isIP(hostname)) {
		const check = tls.checkServerIdentity;
		tls.checkServerIdentity = (_, cert) => check(hostname, cert);
	}
	params.set("sslmode", mode === "no-verify" ? "require" : "verify-full");
	// It would send these to the server, which refuses them.
	for (const name of ["sslnegotiation", "sslrootcert", "uselibpqcompat"]) {
		params.delete(name);
	}

	return parsed.toString();
};

/**
 * The same connection for the Prisma CLI, whose engine reads SSL its own way: it
 * knows `disable`, `prefer` and `require`, takes the CA from `sslcert`, and
 * accepts any certificate unless `sslaccept=strict`.
 */
const toPrismaCliUrl = (url: string) => {
	const parsed = new URL(url);
	const params = parsed.searchParams;
	const mode = params.get("sslmode");
	if (!asksForSsl(params) || mode === "disable") return url;

	const ca = params.get("sslrootcert");
	params.set("sslmode", "require");
	if (mode === "no-verify") params.set("sslaccept", "accept_invalid_certs");
	else if (!params.has("sslaccept")) params.set("sslaccept", "strict");
	if (ca) params.set("sslcert", ca);

	return parsed.toString();
};

/**
 * Resolves the connection for the app, the seed and the Prisma CLI:
 * `DATABASE_URL` when it is set, the `DB_*` variables otherwise.
 */
const parseDatabase = (source: Record<string, unknown>) => {
	const result = isSet(source.DATABASE_URL)
		? urlSchema.safeParse(source)
		: partsSchema
				.transform((db) => ({ ...db, DATABASE_URL: toDatabaseUrl(db) }))
				.safeParse(source);
	if (!result.success) return result;

	const { DATABASE_URL: url, DB_SSL_MODE: mode, DB_SSL_CA: ca } = result.data;
	if (ca && mode !== "verify-full") {
		return {
			success: false as const,
			error: new z.ZodError([
				{
					code: "custom",
					path: ["DB_SSL_CA"],
					message: "DB_SSL_CA needs DB_SSL_MODE=verify-full",
					input: undefined,
				},
			]),
		};
	}

	return {
		success: true as const,
		data: { DATABASE_URL: withSslMode({ url, mode, ca }) },
	};
};

const envSchema = z
	.object({
		PORT: port("PORT"),
		NODE_ENV: z.enum(["development", "production", "test"], {
			error: "NODE_ENV must be development, production or test",
		}),
		JWT_ACCESS_SECRET: jwtSecret("JWT_ACCESS_SECRET"),
		JWT_REFRESH_SECRET: jwtSecret("JWT_REFRESH_SECRET"),
		JWT_ACCESS_EXPIRES_IN: duration("JWT_ACCESS_EXPIRES_IN"),
		JWT_REFRESH_EXPIRES_IN: duration("JWT_REFRESH_EXPIRES_IN"),
		CORS_ORIGINS: z
			.string()
			.optional()
			.transform((value) =>
				(value ?? "")
					.split(",")
					.map((origin) => origin.trim())
					.filter(Boolean),
			),
		TRUST_PROXY_HOPS: wholeNumber("TRUST_PROXY_HOPS", { min: 0, fallback: 0 }),
		LOGIN_FAILURE_LIMIT_PER_IP: wholeNumber("LOGIN_FAILURE_LIMIT_PER_IP", {
			min: 1,
			fallback: 100,
		}),
		API_TITLE: optional.transform((value) => value ?? "API"),
		API_VERSION: optional.transform((value) => value ?? "1.0"),
		API_DESCRIPTION: optional.transform((value) => value ?? "API description"),
		API_SERVER_URL: optional,
		API_SERVER_TITLE: optional.transform((value) => value ?? "Local API"),
	})
	.superRefine((env, ctx) => {
		if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
			ctx.addIssue({
				code: "custom",
				path: ["JWT_REFRESH_SECRET"],
				message: "JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET",
			});
		}

		if (env.NODE_ENV !== "production") return;

		for (const name of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"] as const) {
			if (PLACEHOLDER_SECRET.test(env[name])) {
				ctx.addIssue({
					code: "custom",
					path: [name],
					message: `${name} is a placeholder; generate one with \`openssl rand -base64 48\``,
				});
			}
		}
	})
	.transform((env) => ({
		...env,
		API_SERVER_URL: env.API_SERVER_URL ?? `http://localhost:${env.PORT}`,
	}));

/** The admin password of `.env.example`, which anyone can read. */
export const EXAMPLE_ADMIN_PASSWORD = "Admin@123456";

const seedSchema = z
	.object({
		// An unset NODE_ENV counts as production: the strict side.
		NODE_ENV: optional.pipe(
			z
				.enum(["development", "production", "test"], {
					error: "NODE_ENV must be development, production or test",
				})
				.default("production"),
		),
		ADMIN_EMAIL: z.email({ error: "ADMIN_EMAIL must be an email address" }),
		ADMIN_PASSWORD: z
			.string({ error: "ADMIN_PASSWORD is required" })
			.min(8, "ADMIN_PASSWORD must be at least 8 characters"),
	})
	.superRefine((env, ctx) => {
		if (
			env.NODE_ENV === "production" &&
			env.ADMIN_PASSWORD.trim() === EXAMPLE_ADMIN_PASSWORD
		) {
			ctx.addIssue({
				code: "custom",
				path: ["ADMIN_PASSWORD"],
				message:
					"ADMIN_PASSWORD is the one in .env.example; set your own, or NODE_ENV=development on your machine",
			});
		}
	});

export type Env = z.output<typeof envSchema> & { DATABASE_URL: string };
export type SeedEnv = z.output<typeof seedSchema>;

type Parsed<T> =
	{ success: true; data: T } | { success: false; error: z.ZodError };

/** Returns the data of every result, or throws with the problems of all of them. */
const unwrap = <A, B>(
	first: Parsed<A>,
	second: Parsed<B>,
): { first: A; second: B } => {
	if (first.success && second.success) {
		return { first: first.data, second: second.data };
	}

	const problems = [first, second].flatMap((result) =>
		result.success ? [] : [z.prettifyError(result.error)],
	);
	throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
};

/** Validates the app environment. Passed to `ConfigModule.forRoot({ validate })`. */
export const validateEnv = (source: Record<string, unknown>): Env => {
	const { first, second } = unwrap(
		envSchema.safeParse(source),
		parseDatabase(source),
	);
	return { ...first, ...second };
};

/** Validates the variables the seed script needs. */
export const validateSeedEnv = (
	source: Record<string, unknown>,
): SeedEnv & { DATABASE_URL: string } => {
	const { first, second } = unwrap(
		seedSchema.safeParse(source),
		parseDatabase(source),
	);
	return { ...first, ...second };
};

/** Whether the arguments of `prisma` run Studio, found as the CLI finds it. */
const isStudio = (args: string[]) =>
	args.find(
		(arg, i) =>
			!arg.startsWith("-") &&
			!["--config", "--telemetry-information"].includes(args[i - 1] ?? ""),
	) === "studio";

/**
 * The database URL for the Prisma CLI run with `args`, or undefined when neither
 * `DATABASE_URL` nor every `DB_*` variable is set (enough for `prisma generate`).
 */
export const databaseUrlFrom = (
	source: Record<string, unknown>,
	args: string[] = [],
): string | undefined => {
	const hasParts = PART_NAMES.every((name) => isSet(source[name]));
	if (!isSet(source.DATABASE_URL) && !hasParts) return undefined;

	const database = parseDatabase(source);
	const { second } = unwrap({ success: true, data: null }, database);
	const toUrl = isStudio(args) ? toStudioUrl : toPrismaCliUrl;
	return toUrl(second.DATABASE_URL);
};

/** Default dev origins: the boilerplate-next (3000) and boilerplate-vite (5173) dev servers. */
export const DEV_CORS_ORIGINS = [
	"http://localhost:3000",
	"http://localhost:5173",
];
