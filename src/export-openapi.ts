import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { NestFactory } from "@nestjs/core";

import { createOpenApiDocument } from "./openapi";

/**
 * The app validates its environment on import, and the document doesn't depend
 * on it. These values are used only here, so no `.env` or secret is needed, and
 * they replace whatever the machine has.
 */
const PLACEHOLDER_ENV = {
	NODE_ENV: "test",
	PORT: "3001",
	DATABASE_URL: "postgresql://openapi:openapi@localhost:5432/openapi",
	DB_SSL_MODE: "",
	DB_SSL_CA: "",
	JWT_ACCESS_SECRET: "openapi-export-only-access-secret-000000",
	JWT_REFRESH_SECRET: "openapi-export-only-refresh-secret-00000",
	JWT_ACCESS_EXPIRES_IN: "15m",
	JWT_REFRESH_EXPIRES_IN: "7d",
	TRUST_PROXY_HOPS: "0",
	LOGIN_FAILURE_LIMIT_PER_IP: "100",
};

// One level below the root, both in src/ and in dist/.
const ROOT = resolve(__dirname, "..");
const TARGET = resolve(ROOT, "openapi.json");

const readIfPresent = (path: string) => {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return undefined;
	}
};

/**
 * Writes `openapi.json` at the repository root; with `--check`, only fails when
 * it is stale. Preview mode builds no providers, so no database is needed.
 */
const exportOpenApi = async () => {
	Object.assign(process.env, PLACEHOLDER_ENV);
	const { AppModule } = await import("./app.module.js");
	const { version } = JSON.parse(
		readFileSync(resolve(ROOT, "package.json"), "utf8"),
	) as { version: string };

	const app = await NestFactory.create(AppModule, {
		preview: true,
		logger: false,
	});
	const document = createOpenApiDocument(app, {
		title: "API",
		version,
		description:
			"Errors share one body: `{ statusCode, code, message, details? }`.",
	});
	const contents = `${JSON.stringify(document, null, 2)}\n`;
	await app.close();

	if (!process.argv.includes("--check")) {
		writeFileSync(TARGET, contents);
		console.log(`Wrote ${TARGET}`);
	} else if (readIfPresent(TARGET) !== contents) {
		console.error(
			"openapi.json is stale: run `pnpm openapi:export` and commit it",
		);
		process.exitCode = 1;
	}
};

void exportOpenApi();
