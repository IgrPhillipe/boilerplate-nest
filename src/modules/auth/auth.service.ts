import { randomUUID } from "node:crypto";

import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, type JwtSignOptions } from "@nestjs/jwt";
import { hash, verify } from "@node-rs/argon2";

import type { Env } from "@/config";
import type { UserRecord } from "@/modules/users/repositories";
import { UsersService } from "@/modules/users/users.service";

import type { LoginDto, TokenResponseDto } from "./schemas";
import type { JwtPayload } from "./strategies/jwt-access.strategy";
import type { RefreshTokenUser } from "./strategies/jwt-refresh.strategy";

/** The user a token pair is for, with the stored hash that was checked. */
type TokenSubject = Pick<UserRecord, "id" | "email" | "password">;

@Injectable()
export class AuthService {
	/** Verified against when the email is unknown, so both paths cost one argon2 run. */
	private dummyHash?: Promise<string>;

	constructor(
		private readonly usersService: UsersService,
		private readonly jwtService: JwtService,
		private readonly config: ConfigService<Env, true>,
	) {}

	async validateUser({
		email,
		password,
	}: LoginDto): Promise<UserRecord | null> {
		const user = await this.usersService.findByEmail(email);
		this.dummyHash ??= hash(randomUUID());
		const valid = await verify(
			user?.password ?? (await this.dummyHash),
			password,
		);
		return user && valid ? user : null;
	}

	login(user: TokenSubject): Promise<TokenResponseDto> {
		return this.issueTokens(user);
	}

	async refreshTokens({
		userId,
		refreshToken,
	}: Pick<
		RefreshTokenUser,
		"userId" | "refreshToken"
	>): Promise<TokenResponseDto> {
		const user = await this.usersService.findByIdForAuth(userId);
		if (!user?.refreshToken) throw new UnauthorizedException();
		const valid = await verify(user.refreshToken, refreshToken);
		if (!valid) throw new UnauthorizedException();
		return this.issueTokens(user);
	}

	async logout(userId: string) {
		await this.usersService.updateRefreshToken({
			id: userId,
			refreshToken: null,
		});
	}

	/** Refused when the password changed, or the account was deleted, after the check. */
	private async issueTokens(user: TokenSubject): Promise<TokenResponseDto> {
		const tokens = await this.signTokens(user);
		const saved = await this.usersService.updateRefreshTokenIfPassword({
			id: user.id,
			password: user.password,
			refreshToken: await hash(tokens.refreshToken),
		});
		if (!saved) throw new UnauthorizedException();
		return tokens;
	}

	private async signTokens({
		id,
		email,
	}: Pick<TokenSubject, "id" | "email">): Promise<TokenResponseDto> {
		// A unique jti makes every pair distinct, even when issued in the same second.
		const payload = (): JwtPayload => ({
			sub: id,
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
