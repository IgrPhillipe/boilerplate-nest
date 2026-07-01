import { z } from "zod";

const envSchema = z.object({
	DATABASE_URL: z.string(),
	PORT: z.coerce.number().default(3000),
	NODE_ENV: z
		.enum(["development", "production", "test"])
		.default("development"),
});

const env = envSchema.parse(process.env);

export const config = () => ({
	port: env.PORT,
	nodeEnv: env.NODE_ENV,
	database: {
		url: env.DATABASE_URL,
	},
});
