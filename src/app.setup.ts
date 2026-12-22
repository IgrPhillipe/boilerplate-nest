import {
	type INestApplication,
	StandardSchemaSerializerInterceptor,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import type { Application } from "express";
import helmet from "helmet";
import { Logger } from "nestjs-pino";

import { AllExceptionsFilter } from "@/common/filters";
import { SchemaValidationPipe } from "@/common/pipes";
import { DEV_CORS_ORIGINS, type Env } from "@/config";

import { createOpenApiDocument } from "./openapi";

/** Global app setup shared by `main.ts` and the e2e tests. */
export const configureApp = <T extends INestApplication>(app: T): T => {
	const config = app.get<ConfigService<Env, true>>(ConfigService);
	const nodeEnv = config.get("NODE_ENV", { infer: true });
	const corsOrigins = config.get("CORS_ORIGINS", { infer: true });

	app.useLogger(app.get(Logger));

	// Counts the socket as the first hop, so `req.ip` is the address the last
	// trusted proxy saw, and the socket's own when no proxy is trusted.
	(app.getHttpAdapter().getInstance() as Application).set(
		"trust proxy",
		config.get("TRUST_PROXY_HOPS", { infer: true }),
	);

	app.use(helmet());

	app.enableCors({
		origin:
			corsOrigins.length || nodeEnv === "production"
				? corsOrigins
				: DEV_CORS_ORIGINS,
		methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
		allowedHeaders: ["Content-Type", "Authorization"],
	});

	// Every @Body, @Query and @Param is checked against its schema; a response
	// keeps only the fields of the schema in its @SerializeOptions.
	app.useGlobalPipes(new SchemaValidationPipe());
	app.useGlobalInterceptors(
		new StandardSchemaSerializerInterceptor(app.get(Reflector)),
	);

	app.useGlobalFilters(new AllExceptionsFilter());

	if (nodeEnv !== "production") {
		// Over plain HTTP, browsers would ask for the scripts of the page with
		// HTTPS, which this server doesn't speak.
		app.use(
			"/docs",
			helmet({
				contentSecurityPolicy: {
					directives: { upgradeInsecureRequests: null },
				},
			}),
		);
		SwaggerModule.setup(
			"/docs",
			app,
			createOpenApiDocument(app, {
				title: config.get("API_TITLE", { infer: true }),
				version: config.get("API_VERSION", { infer: true }),
				description: config.get("API_DESCRIPTION", { infer: true }),
				server: {
					url: config.get("API_SERVER_URL", { infer: true }),
					title: config.get("API_SERVER_TITLE", { infer: true }),
				},
			}),
		);
	}

	return app;
};
