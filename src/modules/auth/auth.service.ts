import { randomUUID } from "node:crypto";

import type { Env } from "@config";
import type { UserRecord } from "@modules/users/repositories";
import { UsersService } from "@modules/users/users.service";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, type JwtSignOptions } from "@nestjs/jwt";
import { hash, verify } from "@node-rs/argon2";

import type { TokenResponseDto } from "./dto/token-response.dto";
import type { JwtPayload } from "./strategies/jwt-access.strategy";

@Injectable()
export class AuthService {
	/** Verified against when the email is unknown, so both paths cost one argon2 run. */
	private dummyHash?: Promise<string>;

	constructor(
		private readonly usersService: UsersService,
		private readonly jwtService: JwtService,
		private readonly config: ConfigService<Env, true>,
	) {}

	async validateUser(
		email: string,
		password: string,
	): Promise<UserRecord | null> {
		const user = await this.usersService.findByEmail(email);
		this.dummyHash ??= hash(randomUUID());
		const valid = await verify(
			user?.password ?? (await this.dummyHash),
			password,
		);
		return user && valid ? user : null;
	}

	async login(user: { id: string; email: string }): Promise<TokenResponseDto> {
		const tokens = await this.signTokens(user.id, user.email);
		const hashed = await hash(tokens.refreshToken);
		await this.usersService.updateRefreshToken(user.id, hashed);
		return tokens;
	}

	async refreshTokens(
		userId: string,
		rawRefreshToken: string,
	): Promise<TokenResponseDto> {
		const user = await this.usersService.findByIdForAuth(userId);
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
	): Promise<TokenResponseDto> {
		// A unique jti makes every pair distinct, even when issued in the same second.
		const payload = (): JwtPayload => ({
			sub: userId,
			email,
			jti: randomUUID(),
		});
		const [accessToken, refreshToken] = await Promise.all([
			this.jwtService.signAsync(payload(), {
				secret: this.config.get("JWT_ACCESS_SECRET", { infer: true }),
				expiresIn: this.config.get("JWT_ACCESS_EXPIRES_IN", {
					infer: true,
				}) as JwtSignOptions["expiresIn"],
			}),
			this.jwtService.signAsync(payload(), {
				secret: this.config.get("JWT_REFRESH_SECRET", { infer: true }),
				expiresIn: this.config.get("JWT_REFRESH_EXPIRES_IN", {
					infer: true,
				}) as JwtSignOptions["expiresIn"],
			}),
		]);
		return { accessToken, refreshToken };
	}
}
