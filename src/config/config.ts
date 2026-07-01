import { z } from "zod";

const envSchema = z.object({
	DATABASE_URL: z.string(),
	PORT: z.coerce.number().default(3000),
	NODE_ENV: z
		.enum(["development", "production", "test"])
		.default("development"),
	JWT_ACCESS_SECRET: z.string(),
	JWT_REFRESH_SECRET: z.string(),
	JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
	JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
	OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
	OTEL_SERVICE_NAME: z.string().default("nestjs-api"),
	LOG_TRANSPORT: z.enum(["pretty", "loki", "stdout"]).default("stdout"),
	LOKI_HOST: z.string().default("http://loki:3100"),
});

const env = envSchema.parse(process.env);

export const config = () => ({
	port: env.PORT,
	nodeEnv: env.NODE_ENV,
	database: {
		url: env.DATABASE_URL,
	},
	jwt: {
		accessSecret: env.JWT_ACCESS_SECRET,
		refreshSecret: env.JWT_REFRESH_SECRET,
		accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
		refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
	},
	otel: {
		endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
		serviceName: env.OTEL_SERVICE_NAME,
	},
	log: {
		transport: env.LOG_TRANSPORT,
		lokiHost: env.LOKI_HOST,
	},
});
