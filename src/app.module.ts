import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";

import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { config } from "./config";
import { PrismaModule } from "./infra/prisma/prisma.module";
import { getPinoTransport } from "./logging.config";
import { AuthModule } from "./modules/auth/auth.module";
import { UsersModule } from "./modules/users/users.module";

@Module({
	imports: [
		ConfigModule.forRoot({ isGlobal: true, load: [config] }),
		LoggerModule.forRoot({
			pinoHttp: {
				level: process.env.NODE_ENV !== "production" ? "debug" : "info",
				transport: getPinoTransport(),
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
