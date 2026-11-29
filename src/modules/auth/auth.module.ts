import { ApiConfig } from "@config";
import { UsersModule } from "@modules/users/users.module";
import { Module } from "@nestjs/common";
import { JwtModule, type JwtSignOptions } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";

import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAccessStrategy } from "./strategies/jwt-access.strategy";
import { JwtRefreshStrategy } from "./strategies/jwt-refresh.strategy";
import { LocalStrategy } from "./strategies/local.strategy";

@Module({
	imports: [
		PassportModule,
		JwtModule.register({
			secret: ApiConfig.JWT_ACCESS_SECRET,
			signOptions: {
				expiresIn:
					ApiConfig.JWT_ACCESS_EXPIRES_IN as JwtSignOptions["expiresIn"],
			},
		}),
		UsersModule,
	],
	controllers: [AuthController],
	providers: [
		AuthService,
		LocalStrategy,
		JwtAccessStrategy,
		JwtRefreshStrategy,
	],
	exports: [JwtModule],
})
export class AuthModule {}
