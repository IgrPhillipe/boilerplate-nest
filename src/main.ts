import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module";
import { ApiConfig } from "./config";

const ALLOWED_ORIGINS: string[] = [];

const bootstrap = async () => {
	const app = await NestFactory.create(AppModule, {
		bufferLogs: true,
		cors: {
			origin:
				process.env.NODE_ENV === "development"
					? ["http://localhost:3000", "http://localhost:3001"]
					: ALLOWED_ORIGINS,
			methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
			allowedHeaders: ["Content-Type", "Authorization"],
		},
	});
	app.useLogger(app.get(Logger));

	app.useGlobalPipes(
		new ValidationPipe({
			whitelist: true,
			forbidNonWhitelisted: true,
			transform: true,
			transformOptions: { enableImplicitConversion: true },
		}),
	);

	const swaggerConfig = new DocumentBuilder()
		.setTitle(ApiConfig.API_TITLE)
		.setVersion(ApiConfig.API_VERSION)
		.setDescription(ApiConfig.API_DESCRIPTION)
		.addServer(ApiConfig.API_SERVER_URL, ApiConfig.API_SERVER_TITLE)
		.addBearerAuth()
		.build();

	SwaggerModule.setup(
		"/docs",
		app,
		SwaggerModule.createDocument(app, swaggerConfig),
	);

	await app.listen(ApiConfig.PORT);
};
void bootstrap();
