import { ApiConfig } from "@config";
import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import type { Request } from "express";
import { ExtractJwt, Strategy } from "passport-jwt";

import type { JwtPayload } from "./jwt-access.strategy";

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
	Strategy,
	"jwt-refresh",
) {
	constructor() {
		super({
			jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
			secretOrKey: ApiConfig.JWT_REFRESH_SECRET,
			passReqToCallback: true,
		});
	}

	validate(req: Request, payload: JwtPayload) {
		const authHeader = req.headers.authorization ?? "";
		const refreshToken = authHeader.replace("Bearer ", "").trim();
		return { userId: payload.sub, email: payload.email, refreshToken };
	}
}
