import { z } from "zod";

const REQUIRED_ERROR = "Required environment variable";

const envSchema = z.object({
  POSTGRES_USER: z.string({ error: REQUIRED_ERROR }),
  POSTGRES_PASSWORD: z.string({ error: REQUIRED_ERROR }),
  POSTGRES_DB: z.string({ error: REQUIRED_ERROR }),
  POSTGRES_HOST: z.string({ error: REQUIRED_ERROR }),
  POSTGRES_PORT: z.coerce.number({ error: REQUIRED_ERROR }),
  PORT: z.coerce.number({ error: REQUIRED_ERROR }),
  NODE_ENV: z.enum(["development", "production", "test"], {
    error: REQUIRED_ERROR,
  }),
});

type Env = z.infer<typeof envSchema>;

export class ApiConfig {
  public static PORT: number;
  public static NODE_ENV: "development" | "production" | "test";
  public static DATABASE_URL: string;

  public static bootstrap(config: Record<string, unknown>): Env {
    const env = envSchema.parse(config);

    ApiConfig.PORT = env.PORT;
    ApiConfig.NODE_ENV = env.NODE_ENV;
    ApiConfig.DATABASE_URL = `postgresql://${env.POSTGRES_USER}:${env.POSTGRES_PASSWORD}@${env.POSTGRES_HOST}:${env.POSTGRES_PORT}/${env.POSTGRES_DB}`;

    return env;
  }
}
