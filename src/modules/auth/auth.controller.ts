import {
	Body,
	Controller,
	HttpCode,
	HttpStatus,
	Ip,
	Post,
	SerializeOptions,
	UnauthorizedException,
	UseGuards,
} from "@nestjs/common";
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiOperation,
	ApiResponse,
	ApiTags,
	ApiTooManyRequestsResponse,
	ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { CurrentUser, Public } from "@/common/decorators";

import { AuthService } from "./auth.service";
import { JwtRefreshGuard } from "./guards/jwt-refresh.guard";
import { LoginAttempts } from "./login-attempts.service";
import { type LoginDto, loginSchema, tokenResponseSchema } from "./schemas";
import type { RefreshTokenUser } from "./strategies/jwt-refresh.strategy";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
	constructor(
		private readonly authService: AuthService,
		private readonly loginAttempts: LoginAttempts,
	) {}

	@Public()
	@Post("login")
	@HttpCode(HttpStatus.OK)
	@SerializeOptions({ schema: tokenResponseSchema })
	@ApiOperation({ summary: "Login with email and password" })
	@ApiResponse({
		status: 200,
		description: "Returns access and refresh tokens",
		standardSchema: tokenResponseSchema,
	})
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiUnauthorizedResponse({ description: "Invalid credentials" })
	@ApiTooManyRequestsResponse({
		description: "Too many wrong passwords, for this email or this address",
		headers: {
			"Retry-After": {
				description: "Seconds to wait before another attempt",
				schema: { type: "integer" },
			},
		},
	})
	async login(
		@Body({ schema: loginSchema }) dto: LoginDto,
		@Ip() address: string | undefined,
	) {
		const user = await this.loginAttempts.run(
			{ email: dto.email, address },
			() => this.authService.validateUser(dto),
		);
		if (!user) throw new UnauthorizedException();
		return this.authService.login(user);
	}

	// The refresh token is checked by JwtRefreshGuard, not the global access guard.
	@Public()
	@UseGuards(JwtRefreshGuard)
	@Post("refresh")
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth()
	@SerializeOptions({ schema: tokenResponseSchema })
	@ApiOperation({ summary: "Rotate refresh token and get new token pair" })
	@ApiResponse({
		status: 200,
		description: "New token pair",
		standardSchema: tokenResponseSchema,
	})
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiUnauthorizedResponse({ description: "Invalid or expired refresh token" })
	refresh(@CurrentUser() user: RefreshTokenUser) {
		return this.authService.refreshTokens(user);
	}

	@Post("logout")
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiBearerAuth()
	@ApiOperation({ summary: "Logout and invalidate refresh token" })
	@ApiResponse({ status: 204, description: "Logged out" })
	@ApiUnauthorizedResponse({ description: "Unauthorized" })
	logout(@CurrentUser("userId") userId: string) {
		return this.authService.logout(userId);
	}
}
