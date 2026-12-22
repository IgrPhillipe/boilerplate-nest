import {
	type INestApplication,
	StandardSchemaSerializerInterceptor,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Logger } from "nestjs-pino";

import { AllExceptionsFilter } from "@/common/filters";
import { SchemaValidationPipe } from "@/common/pipes";
import { DEV_CORS_ORIGINS, type Env } from "@/config";

/** Global app setup shared by `main.ts` and the e2e tests. */
export const configureApp = <T extends INestApplication>(app: T): T => {
	const config = app.get<ConfigService<Env, true>>(ConfigService);
	const nodeEnv = config.get("NODE_ENV", { infer: true });
	const corsOrigins = config.get("CORS_ORIGINS", { infer: true });

	app.useLogger(app.get(Logger));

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
		const swaggerConfig = new DocumentBuilder()
			.setTitle(config.get("API_TITLE", { infer: true }))
			.setVersion(config.get("API_VERSION", { infer: true }))
			.setDescription(config.get("API_DESCRIPTION", { infer: true }))
			.addServer(
				config.get("API_SERVER_URL", { infer: true }),
				config.get("API_SERVER_TITLE", { infer: true }),
			)
			.addBearerAuth()
			.build();

		SwaggerModule.setup(
			"/docs",
			app,
			SwaggerModule.createDocument(app, swaggerConfig),
		);
	}

	return app;
};
