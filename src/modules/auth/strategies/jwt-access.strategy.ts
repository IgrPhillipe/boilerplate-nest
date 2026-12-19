import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

import type { Env } from "@/config";
import type { AuthenticatedUser } from "@/modules/auth/types";
import { UsersService } from "@/modules/users/users.service";

export interface JwtPayload {
	sub: string;
	email: string;
	jti: string;
}

@Injectable()
export class JwtAccessStrategy extends PassportStrategy(Strategy, "jwt") {
	constructor(
		config: ConfigService<Env, true>,
		private readonly usersService: UsersService,
	) {
		super({
			jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
			secretOrKey: config.get("JWT_ACCESS_SECRET", { infer: true }),
		});
	}

	/** Rejects tokens of users that were deleted after the token was issued. */
	async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
		const user = await this.usersService.findByIdForAuth(payload.sub);
		if (!user) throw new UnauthorizedException();

		return { userId: user.id, email: user.email, role: user.role };
	}
}
