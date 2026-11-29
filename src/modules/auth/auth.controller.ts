import { CurrentUser, Public } from "@common/decorators";
import {
	Body,
	Controller,
	HttpCode,
	HttpStatus,
	Post,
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
import { ThrottlerGuard } from "@nestjs/throttler";

import { AuthService } from "./auth.service";
import { LoginDto, TokenResponseDto } from "./dto";
import { JwtRefreshGuard } from "./guards/jwt-refresh.guard";
import type { RefreshTokenUser } from "./strategies/jwt-refresh.strategy";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
	constructor(private authService: AuthService) {}

	@Public()
	@UseGuards(ThrottlerGuard)
	@Post("login")
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: "Login with email and password" })
	@ApiResponse({
		status: 200,
		description: "Returns access and refresh tokens",
		type: TokenResponseDto,
	})
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiUnauthorizedResponse({ description: "Invalid credentials" })
	@ApiTooManyRequestsResponse({ description: "Too many login attempts" })
	async login(@Body() dto: LoginDto) {
		const user = await this.authService.validateUser(dto.email, dto.password);
		if (!user) throw new UnauthorizedException();
		return this.authService.login(user);
	}

	// The refresh token is checked by JwtRefreshGuard, not the global access guard.
	@Public()
	@UseGuards(JwtRefreshGuard)
	@Post("refresh")
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth()
	@ApiOperation({ summary: "Rotate refresh token and get new token pair" })
	@ApiResponse({
		status: 200,
		description: "New token pair",
		type: TokenResponseDto,
	})
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiUnauthorizedResponse({ description: "Invalid or expired refresh token" })
	refresh(@CurrentUser() user: RefreshTokenUser) {
		return this.authService.refreshTokens(user.userId, user.refreshToken);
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
