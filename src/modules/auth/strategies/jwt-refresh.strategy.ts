import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import type { Request } from "express";
import { ExtractJwt, Strategy } from "passport-jwt";

import type { Env } from "@/config";

import type { JwtPayload } from "./jwt-access.strategy";

export type RefreshTokenUser = {
	userId: string;
	email: string;
	refreshToken: string;
};

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
	Strategy,
	"jwt-refresh",
) {
	constructor(config: ConfigService<Env, true>) {
		super({
			jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
			secretOrKey: config.get("JWT_REFRESH_SECRET", { infer: true }),
			passReqToCallback: true,
		});
	}

	validate(req: Request, payload: JwtPayload): RefreshTokenUser {
		const refreshToken = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
		if (!refreshToken) throw new UnauthorizedException();
		return { userId: payload.sub, email: payload.email, refreshToken };
	}
}
