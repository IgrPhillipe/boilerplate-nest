import { z } from "zod";

const envSchema = z.object({
	DATABASE_URL: z.string({ error: "Required environment variable" }),
	PORT: z.coerce.number({ error: "Required environment variable" }),
	NODE_ENV: z
		.enum(["development", "production", "test"])
		.default("development"),
	JWT_ACCESS_SECRET: z.string({ error: "Required environment variable" }),
	JWT_REFRESH_SECRET: z.string({ error: "Required environment variable" }),
	JWT_ACCESS_EXPIRES_IN: z.string({ error: "Required environment variable" }),
	JWT_REFRESH_EXPIRES_IN: z.string({ error: "Required environment variable" }),
	API_TITLE: z.string({ error: "Required environment variable" }),
	API_VERSION: z.string({ error: "Required environment variable" }),
	API_DESCRIPTION: z.string({ error: "Required environment variable" }),
	API_SERVER_URL: z.string({ error: "Required environment variable" }),
	API_SERVER_TITLE: z.string({ error: "Required environment variable" }),
});

type Env = z.infer<typeof envSchema>;

export class ApiConfig {
	public static PORT: number;
	public static NODE_ENV: "development" | "production" | "test";
	public static DATABASE_URL: string;
	public static JWT_ACCESS_SECRET: string;
	public static JWT_REFRESH_SECRET: string;
	public static JWT_ACCESS_EXPIRES_IN: string;
	public static JWT_REFRESH_EXPIRES_IN: string;
	public static API_TITLE: string;
	public static API_VERSION: string;
	public static API_DESCRIPTION: string;
	public static API_SERVER_URL: string;
	public static API_SERVER_TITLE: string;

	public static bootstrap(config: Record<string, unknown>): Env {
		const env = envSchema.parse(config);

		ApiConfig.PORT = env.PORT;
		ApiConfig.NODE_ENV = env.NODE_ENV;
		ApiConfig.DATABASE_URL = env.DATABASE_URL;
		ApiConfig.JWT_ACCESS_SECRET = env.JWT_ACCESS_SECRET;
		ApiConfig.JWT_REFRESH_SECRET = env.JWT_REFRESH_SECRET;
		ApiConfig.JWT_ACCESS_EXPIRES_IN = env.JWT_ACCESS_EXPIRES_IN;
		ApiConfig.JWT_REFRESH_EXPIRES_IN = env.JWT_REFRESH_EXPIRES_IN;
		ApiConfig.API_TITLE = env.API_TITLE;
		ApiConfig.API_VERSION = env.API_VERSION;
		ApiConfig.API_DESCRIPTION = env.API_DESCRIPTION;
		ApiConfig.API_SERVER_URL = env.API_SERVER_URL;
		ApiConfig.API_SERVER_TITLE = env.API_SERVER_TITLE;

		return env;
	}
}
