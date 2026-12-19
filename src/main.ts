import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";

import type { Env } from "@/config";

import { AppModule } from "./app.module";
import { configureApp } from "./app.setup";

const bootstrap = async () => {
	const app = configureApp(
		await NestFactory.create(AppModule, { bufferLogs: true }),
	);
	const config = app.get<ConfigService<Env, true>>(ConfigService);

	app.enableShutdownHooks();
	await app.listen(config.get("PORT", { infer: true }));
};
void bootstrap();
