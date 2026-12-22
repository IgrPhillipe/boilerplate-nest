import { z } from "zod";

const required = (name: string) => {
	const error = `${name} is required`;
	return z.string({ error }).trim().min(1, error);
};

const optional = (fallback: string) =>
	z
		.string()
		.optional()
		.transform((value) => value?.trim() || fallback);

/** An optional whole number of at least `min`. */
const wholeNumber = (name: string, min: number, fallback: number) => {
	const error = `${name} must be a whole number, ${min} or more`;
	return optional(String(fallback)).pipe(
		z.coerce.number<string>({ error }).int(error).min(min, error),
	);
};

const port = (name: string) => {
	const error = `${name} must be a port number`;
	return z.coerce.number({ error }).int(error).min(1, error).max(65_535, error);
};

const nodeEnv = z.enum(["development", "production", "test"], {
	error: "NODE_ENV must be development, production or test",
});

const jwtSecret = (name: string) =>
	required(name).min(32, `${name} must be at least 32 characters`);

/** The unit is required: `jsonwebtoken` reads a bare "900" as milliseconds. */
const duration = (name: string) =>
	required(name).regex(
		/^[1-9]\d*[smhdw]$/,
		`${name} must be a whole number with a unit, such as 900s, 15m or 7d`,
	);

/** Secrets that look copied from `.env.example` or docs. Rejected in production. */
const PLACEHOLDER_SECRET = /change[-_ ]?me|your[-_ ]|placeholder|example/i;

const envSchema = z
	.object({
		PORT: port("PORT"),
		NODE_ENV: nodeEnv,
		JWT_ACCESS_SECRET: jwtSecret("JWT_ACCESS_SECRET"),
		JWT_REFRESH_SECRET: jwtSecret("JWT_REFRESH_SECRET"),
		JWT_ACCESS_EXPIRES_IN: duration("JWT_ACCESS_EXPIRES_IN"),
		JWT_REFRESH_EXPIRES_IN: duration("JWT_REFRESH_EXPIRES_IN"),
		CORS_ORIGINS: optional("").transform((value) =>
			value
				.split(",")
				.map((origin) => origin.trim())
				.filter(Boolean),
		),
		TRUST_PROXY_HOPS: wholeNumber("TRUST_PROXY_HOPS", 0, 0),
		LOGIN_FAILURE_LIMIT_PER_IP: wholeNumber(
			"LOGIN_FAILURE_LIMIT_PER_IP",
			1,
			100,
		),
		API_TITLE: optional("API"),
		API_VERSION: optional("1.0"),
		API_DESCRIPTION: optional("API description"),
		API_SERVER_URL: optional(""),
		API_SERVER_TITLE: optional("Local API"),
	})
	.refine((env) => env.JWT_ACCESS_SECRET !== env.JWT_REFRESH_SECRET, {
		path: ["JWT_REFRESH_SECRET"],
		error: "JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET",
	})
	.refine(
		(env) =>
			env.NODE_ENV !== "production" ||
			![env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET].some((secret) =>
				PLACEHOLDER_SECRET.test(secret),
			),
		"A JWT secret is a placeholder; generate each one with `openssl rand -base64 48`",
	)
	.transform((env) => ({
		...env,
		API_SERVER_URL: env.API_SERVER_URL || `http://localhost:${env.PORT}`,
	}));

/** The admin password of `.env.example`, which anyone can read. */
const EXAMPLE_ADMIN_PASSWORD = "Admin@123456";

const seedSchema = z
	.object({
		// An unset NODE_ENV counts as production: the strict side.
		NODE_ENV: optional("production").pipe(nodeEnv),
		ADMIN_EMAIL: z.email("ADMIN_EMAIL must be an email address"),
		ADMIN_PASSWORD: z
			.string("ADMIN_PASSWORD is required")
			.min(8, "ADMIN_PASSWORD must be at least 8 characters"),
	})
	.refine(
		(env) =>
			env.NODE_ENV !== "production" ||
			env.ADMIN_PASSWORD.trim() !== EXAMPLE_ADMIN_PASSWORD,
		{
			path: ["ADMIN_PASSWORD"],
			error:
				"ADMIN_PASSWORD is the one in .env.example; set your own, or NODE_ENV=development on your machine",
		},
	);

const urlSchema = z.object({
	DATABASE_URL: required("DATABASE_URL").refine(
		(value) => URL.canParse(value) && /^postgres(ql)?:/.test(value),
		"DATABASE_URL must be a postgresql:// URL, with special characters in the user and password percent-encoded",
	),
});

const partsSchema = z
	.object({
		DB_HOST: required("DB_HOST"),
		DB_PORT: port("DB_PORT"),
		DB_USER: required("DB_USER"),
		DB_PASSWORD: required("DB_PASSWORD"),
		DB_NAME: required("DB_NAME"),
	})
	.transform((db) => ({
		DATABASE_URL: `postgresql://${encodeURIComponent(db.DB_USER)}:${encodeURIComponent(db.DB_PASSWORD)}@${db.DB_HOST}:${db.DB_PORT}/${encodeURIComponent(db.DB_NAME)}?schema=public`,
	}));

/** Refused rather than ignored: an old `.env` would connect without SSL. */
const removedSsl = (name: string) =>
	z
		.string()
		.trim()
		.max(0, `${name} was removed: set SSL in DATABASE_URL (see docs/deploy.md)`)
		.optional();

const removedSslSchema = z.object({
	DB_SSL_MODE: removedSsl("DB_SSL_MODE"),
	DB_SSL_CA: removedSsl("DB_SSL_CA"),
});

type Source = Record<string, unknown>;

/** `DATABASE_URL` when it is set, the `DB_*` variables otherwise. */
const databaseSchema = (source: Source) =>
	removedSslSchema.and(source.DATABASE_URL ? urlSchema : partsSchema);

/** Its error names each problem, never the value of a variable. */
const parse = <T>(schema: z.ZodType<T>, source: Source): T => {
	const result = schema.safeParse(source);
	if (result.success) return result.data;
	throw new Error(
		`Invalid environment variables:\n${z.prettifyError(result.error)}`,
	);
};

/** Validates the app environment. Passed to `ConfigModule.forRoot({ validate })`. */
export const validateEnv = (source: Source) =>
	parse(envSchema.and(databaseSchema(source)), source);

export type Env = ReturnType<typeof validateEnv>;

/** Validates the variables the seed script needs. */
export const validateSeedEnv = (source: Source) =>
	parse(seedSchema.and(databaseSchema(source)), source);

/** For the Prisma CLI: undefined without a database, enough for `prisma generate`. */
export const databaseUrlFrom = (source: Source) =>
	source.DATABASE_URL || source.DB_HOST
		? parse(databaseSchema(source), source).DATABASE_URL
		: undefined;

/** Default dev origins: the boilerplate-next (3000) and boilerplate-vite (5173) dev servers. */
export const DEV_CORS_ORIGINS = [
	"http://localhost:3000",
	"http://localhost:5173",
];
