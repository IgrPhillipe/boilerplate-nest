import { z } from "zod";

const required = (name: string) =>
	z
		.string({ error: `${name} is required` })
		.trim()
		.min(1, `${name} is required`);

const port = (name: string) =>
	z.coerce
		.number({ error: `${name} must be a port number` })
		.int(`${name} must be a port number`)
		.positive(`${name} must be a port number`);

/** Secrets that look copied from `.env.example` or docs. Rejected in production. */
const PLACEHOLDER_SECRET = /change[-_ ]?me|your[-_ ]|placeholder|example/i;

const jwtSecret = (name: string) =>
	required(name).min(32, `${name} must be at least 32 characters`);

const optional = z
	.string()
	.optional()
	.transform((value) => value?.trim() || undefined);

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

const databaseSchema = z.object({
	DB_HOST: required("DB_HOST"),
	DB_PORT: port("DB_PORT"),
	DB_USER: required("DB_USER"),
	DB_PASSWORD: required("DB_PASSWORD"),
	DB_NAME: required("DB_NAME"),
});

const toDatabaseUrl = (db: z.output<typeof databaseSchema>) =>
	`postgresql://${encodeURIComponent(db.DB_USER)}:${encodeURIComponent(db.DB_PASSWORD)}@${db.DB_HOST}:${db.DB_PORT}/${db.DB_NAME}?schema=public`;

const envSchema = databaseSchema
	.extend({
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
		LOGIN_RATE_LIMIT: z.coerce
			.number({ error: "LOGIN_RATE_LIMIT must be a number" })
			.int()
			.positive()
			.default(5),
		LOGIN_RATE_TTL_MS: z.coerce
			.number({ error: "LOGIN_RATE_TTL_MS must be a number" })
			.int()
			.positive()
			.default(60_000),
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
		DATABASE_URL: toDatabaseUrl(env),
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

export type Env = z.output<typeof envSchema>;
export type SeedEnv = z.output<typeof seedSchema>;

const parse = <T extends z.ZodType>({
	schema,
	source,
}: {
	schema: T;
	source: Record<string, unknown>;
}): z.output<T> => {
	const result = schema.safeParse(source);

	if (!result.success) {
		throw new Error(
			`Invalid environment variables:\n${z.prettifyError(result.error)}`,
		);
	}

	return result.data;
};

/** Validates the app environment. Passed to `ConfigModule.forRoot({ validate })`. */
export const validateEnv = (source: Record<string, unknown>): Env =>
	parse({ schema: envSchema, source });

/** Validates the variables the seed script needs. */
export const validateSeedEnv = (
	source: Record<string, unknown>,
): SeedEnv & { DATABASE_URL: string } => {
	const db = parse({ schema: databaseSchema, source });
	return {
		...parse({ schema: seedSchema, source }),
		DATABASE_URL: toDatabaseUrl(db),
	};
};

/**
 * Builds the database URL for the Prisma CLI, or returns undefined when the
 * `DB_*` variables are missing (enough for `prisma generate`).
 */
export const databaseUrlFrom = (
	source: Record<string, unknown>,
): string | undefined => {
	const result = databaseSchema.safeParse(source);
	return result.success ? toDatabaseUrl(result.data) : undefined;
};

/** Default dev origins: the boilerplate-next (3000) and boilerplate-vite (5173) dev servers. */
export const DEV_CORS_ORIGINS = [
	"http://localhost:3000",
	"http://localhost:5173",
];
