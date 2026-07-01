import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module";
import "./telemetry";

const bootstrap = async () => {
	const app = await NestFactory.create(AppModule, { bufferLogs: true });
	app.useLogger(app.get(Logger));

	const swaggerConfig = new DocumentBuilder()
		.setTitle("NestJS API")
		.setVersion("1.0")
		.addBearerAuth()
		.build();
	SwaggerModule.setup(
		"/docs",
		app,
		SwaggerModule.createDocument(app, swaggerConfig),
	);

	await app.listen(process.env.PORT ?? 3000);
};
void bootstrap();
