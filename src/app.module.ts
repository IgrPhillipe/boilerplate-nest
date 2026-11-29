import { type Env, validateEnv } from "@config";
import { PrismaModule } from "@infra/prisma/prisma.module";
import { AuthModule } from "@modules/auth/auth.module";
import { UsersModule } from "@modules/users/users.module";
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";

import { AppController } from "./app.controller";
import { AppService } from "./app.service";

/** pino-pretty is a dev dependency, so the production Docker image does not ship it. */
const prettyTransport = () => {
	try {
		require.resolve("pino-pretty");
		return { target: "pino-pretty" };
	} catch {
		return undefined;
	}
};

const LOG_LEVEL: Record<Env["NODE_ENV"], string> = {
	development: "debug",
	production: "info",
	test: "silent",
};

@Module({
	imports: [
		ConfigModule.forRoot({
			isGlobal: true,
			cache: true,
			validate: validateEnv,
		}),
		LoggerModule.forRootAsync({
			inject: [ConfigService],
			useFactory: (config: ConfigService<Env, true>) => {
				const nodeEnv = config.get("NODE_ENV", { infer: true });
				return {
					pinoHttp: {
						level: LOG_LEVEL[nodeEnv],
						// Production logs stay as JSON.
						transport:
							nodeEnv === "development" ? prettyTransport() : undefined,
					},
				};
			},
		}),
		PrismaModule,
		UsersModule,
		AuthModule,
	],
	controllers: [AppController],
	providers: [AppService],
})
export class AppModule {}
