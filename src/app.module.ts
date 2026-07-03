import { PrismaModule } from "@infra/prisma/prisma.module";
import { AuthModule } from "@modules/auth/auth.module";
import { CoursesModule } from "@modules/courses/courses.module";
import { UsersModule } from "@modules/users/users.module";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";

import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { ApiConfig } from "./config";

@Module({
	imports: [
		ConfigModule.forRoot({
			isGlobal: true,
			validate: (config) => ApiConfig.bootstrap(config),
		}),
		LoggerModule.forRoot({
			pinoHttp: {
				level: process.env.NODE_ENV !== "production" ? "debug" : "info",
				transport: { target: "pino-pretty" },
			},
		}),
		PrismaModule,
		UsersModule,
		AuthModule,
		CoursesModule,
	],
	controllers: [AppController],
	providers: [AppService],
})
export class AppModule {}
