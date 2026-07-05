import { ApiConfig } from "@config";
import { UsersService } from "@modules/users/users.service";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { hash, verify } from "@node-rs/argon2";

import type { TokenResponseDto } from "./dto/token-response.dto";

@Injectable()
export class AuthService {
	constructor(
		private usersService: UsersService,
		private jwtService: JwtService,
	) {}

	async validateUser(email: string, password: string) {
		const user = await this.usersService.findByEmail(email);
		if (!user) return null;
		const valid = await verify(user.password, password);
		if (!valid) return null;
		return user;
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
		const payload = { sub: userId, email };
		const [accessToken, refreshToken] = await Promise.all([
			this.jwtService.signAsync(payload, {
				secret: ApiConfig.JWT_ACCESS_SECRET,
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				expiresIn: ApiConfig.JWT_ACCESS_EXPIRES_IN as any,
			}),
			this.jwtService.signAsync(payload, {
				secret: ApiConfig.JWT_REFRESH_SECRET,
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				expiresIn: ApiConfig.JWT_REFRESH_EXPIRES_IN as any,
			}),
		]);
		return { accessToken, refreshToken };
	}
}
