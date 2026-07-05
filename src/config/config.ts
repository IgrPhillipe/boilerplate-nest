import { z } from "zod";

const REQUIRED_ERROR = "Required environment variable";

const envSchema = z.object({
	DB_HOST: z.string({ error: REQUIRED_ERROR }),
	DB_PORT: z.coerce.number({ error: REQUIRED_ERROR }),
	DB_USER: z.string({ error: REQUIRED_ERROR }),
	DB_PASSWORD: z.string({ error: REQUIRED_ERROR }),
	DB_NAME: z.string({ error: REQUIRED_ERROR }),
	PORT: z.coerce.number({ error: REQUIRED_ERROR }),
	NODE_ENV: z.enum(["development", "production", "test"], {
		error: REQUIRED_ERROR,
	}),
	JWT_ACCESS_SECRET: z.string({ error: REQUIRED_ERROR }),
	JWT_REFRESH_SECRET: z.string({ error: REQUIRED_ERROR }),
	JWT_ACCESS_EXPIRES_IN: z.string({ error: REQUIRED_ERROR }),
	JWT_REFRESH_EXPIRES_IN: z.string({ error: REQUIRED_ERROR }),
	API_TITLE: z.string({ error: REQUIRED_ERROR }),
	API_VERSION: z.string({ error: REQUIRED_ERROR }),
	API_DESCRIPTION: z.string({ error: REQUIRED_ERROR }),
	API_SERVER_URL: z.string({ error: REQUIRED_ERROR }),
	API_SERVER_TITLE: z.string({ error: REQUIRED_ERROR }),
});

type Env = z.infer<typeof envSchema>;

export class ApiConfig {
	public static PORT: number;
	public static NODE_ENV: "development" | "production" | "test";
	public static DATABASE_URL: string;
	public static DB_HOST: string;
	public static DB_PORT: number;
	public static DB_USER: string;
	public static DB_PASSWORD: string;
	public static DB_NAME: string;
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
		ApiConfig.DB_HOST = env.DB_HOST;
		ApiConfig.DB_PORT = env.DB_PORT;
		ApiConfig.DB_USER = env.DB_USER;
		ApiConfig.DB_PASSWORD = env.DB_PASSWORD;
		ApiConfig.DB_NAME = env.DB_NAME;
		ApiConfig.DATABASE_URL = `postgresql://${env.DB_USER}:${env.DB_PASSWORD}@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}?schema=public`;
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
