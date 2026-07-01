import {
	Controller,
	HttpCode,
	HttpStatus,
	Post,
	Request,
	UseGuards,
} from "@nestjs/common";
import {
	ApiBearerAuth,
	ApiBody,
	ApiOperation,
	ApiResponse,
	ApiTags,
} from "@nestjs/swagger";

import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { JwtRefreshGuard } from "./guards/jwt-refresh.guard";
import { LocalAuthGuard } from "./guards/local-auth.guard";
import type { LoginDto } from "./schemas/auth.schema";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
	constructor(private authService: AuthService) {}

	@UseGuards(LocalAuthGuard)
	@Post("login")
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: "Login with email and password" })
	@ApiBody({
		schema: {
			type: "object",
			properties: {
				email: { type: "string", format: "email" },
				password: { type: "string" },
			},
			required: ["email", "password"],
		},
	})
	@ApiResponse({
		status: 200,
		description: "Returns access and refresh tokens",
	})
	@ApiResponse({ status: 401, description: "Invalid credentials" })
	login(@Request() req: { user: { id: string; email: string } }) {
		return this.authService.login(req.user);
	}

	@UseGuards(JwtRefreshGuard)
	@Post("refresh")
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth()
	@ApiOperation({ summary: "Rotate refresh token and get new token pair" })
	@ApiResponse({ status: 200, description: "New token pair" })
	@ApiResponse({ status: 401, description: "Invalid or expired refresh token" })
	refresh(
		@Request()
		req: { user: { userId: string; email: string; refreshToken: string } },
	) {
		return this.authService.refreshTokens(
			req.user.userId,
			req.user.refreshToken,
		);
	}

	@UseGuards(JwtAuthGuard)
	@Post("logout")
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiBearerAuth()
	@ApiOperation({ summary: "Logout and invalidate refresh token" })
	@ApiResponse({ status: 204, description: "Logged out" })
	logout(@Request() req: { user: { userId: string } }) {
		return this.authService.logout(req.user.userId);
	}
}
