import { UsersService } from "@modules/users/users.service";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { hash, verify } from "@node-rs/argon2";

import type { TokenResponse } from "./schemas/auth.schema";

@Injectable()
export class AuthService {
	constructor(
		private usersService: UsersService,
		private jwtService: JwtService,
		private config: ConfigService,
	) {}

	async validateUser(email: string, password: string) {
		const user = await this.usersService.findByEmail(email);
		if (!user) return null;
		const valid = await verify(user.password, password);
		if (!valid) return null;
		return user;
	}

	async login(user: { id: string; email: string }): Promise<TokenResponse> {
		const tokens = await this.signTokens(user.id, user.email);
		const hashed = await hash(tokens.refreshToken);
		await this.usersService.updateRefreshToken(user.id, hashed);
		return tokens;
	}

	async refreshTokens(
		userId: string,
		rawRefreshToken: string,
	): Promise<TokenResponse> {
		const user = await this.usersService.findOne(userId);
		if (!user?.refreshToken) throw new UnauthorizedException();
		const valid = await verify(user.refreshToken, rawRefreshToken);
		if (!valid) throw new UnauthorizedException();
		const tokens = await this.signTokens(user.id, user.email);
		const hashed = await hash(tokens.refreshToken);
		await this.usersService.updateRefreshToken(user.id, hashed);
		return tokens;
	}

	async logout(userId: string) {
		await this.usersService.updateRefreshToken(userId, null);
	}

	private async signTokens(
		userId: string,
		email: string,
	): Promise<TokenResponse> {
		const payload = { sub: userId, email };
		const [accessToken, refreshToken] = await Promise.all([
			this.jwtService.signAsync(payload, {
				secret: this.config.get<string>("jwt.accessSecret"),
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				expiresIn: this.config.get("jwt.accessExpiresIn") as any,
			}),
			this.jwtService.signAsync(payload, {
				secret: this.config.get<string>("jwt.refreshSecret"),
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				expiresIn: this.config.get("jwt.refreshExpiresIn") as any,
			}),
		]);
		return { accessToken, refreshToken };
	}
}
