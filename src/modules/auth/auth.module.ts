import type { Env } from "@config";
import { UsersModule } from "@modules/users/users.module";
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule, type JwtSignOptions } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { ThrottlerModule } from "@nestjs/throttler";

import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { RolesGuard } from "./guards/roles.guard";
import { JwtAccessStrategy } from "./strategies/jwt-access.strategy";
import { JwtRefreshStrategy } from "./strategies/jwt-refresh.strategy";
import { LocalStrategy } from "./strategies/local.strategy";

@Module({
	imports: [
		PassportModule,
		JwtModule.registerAsync({
			inject: [ConfigService],
			useFactory: (config: ConfigService<Env, true>) => ({
				secret: config.get("JWT_ACCESS_SECRET", { infer: true }),
				signOptions: {
					expiresIn: config.get("JWT_ACCESS_EXPIRES_IN", {
						infer: true,
					}) as JwtSignOptions["expiresIn"],
				},
			}),
		}),
		// Applied only where ThrottlerGuard is used (POST /auth/login).
		ThrottlerModule.forRootAsync({
			inject: [ConfigService],
			useFactory: (config: ConfigService<Env, true>) => [
				{
					name: "login",
					ttl: config.get("LOGIN_RATE_TTL_MS", { infer: true }),
					limit: config.get("LOGIN_RATE_LIMIT", { infer: true }),
				},
			],
		}),
		UsersModule,
	],
	controllers: [AuthController],
	providers: [
		AuthService,
		LocalStrategy,
		JwtAccessStrategy,
		JwtRefreshStrategy,
		// Order matters: authenticate first, then check roles.
		{ provide: APP_GUARD, useClass: JwtAuthGuard },
		{ provide: APP_GUARD, useClass: RolesGuard },
	],
	exports: [JwtModule],
})
export class AuthModule {}
