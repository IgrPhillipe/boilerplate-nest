/**
 * A valid environment for `validateEnv`. The secrets are fake and only meet
 * the length rule; no real key ever goes in a fixture.
 */
export const buildEnv = (
	overrides: Record<string, string> = {},
): Record<string, string> => ({
	PORT: "3001",
	NODE_ENV: "test",
	DB_HOST: "localhost",
	DB_PORT: "5432",
	DB_USER: "postgres",
	DB_PASSWORD: "fixture-db-password",
	DB_NAME: "app",
	JWT_ACCESS_SECRET: "a".repeat(32),
	JWT_REFRESH_SECRET: "b".repeat(32),
	JWT_ACCESS_EXPIRES_IN: "15m",
	JWT_REFRESH_EXPIRES_IN: "7d",
	API_TITLE: "API",
	API_VERSION: "1.0",
	API_DESCRIPTION: "API",
	API_SERVER_URL: "http://localhost:3001",
	API_SERVER_TITLE: "Local",
	...overrides,
});
