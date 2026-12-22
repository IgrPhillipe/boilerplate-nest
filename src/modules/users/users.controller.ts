import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Ip,
	Param,
	Patch,
	Post,
	Put,
	Query,
	SerializeOptions,
} from "@nestjs/common";
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiConflictResponse,
	ApiCreatedResponse,
	ApiForbiddenResponse,
	ApiNoContentResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
	ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { CurrentUser, Roles } from "@/common/decorators";
import { ApiTooManyAttempts } from "@/modules/auth/api-too-many-attempts.decorator";
import type { AuthenticatedUser } from "@/modules/auth/types";
import { Role } from "@/modules/users/repositories";

import {
	type ChangeEmailDto,
	type ChangePasswordDto,
	type CreateUserDto,
	changeEmailSchema,
	changePasswordSchema,
	createUserSchema,
	type ListUsersQueryDto,
	listUsersQuerySchema,
	type SetEmailDto,
	type SetPasswordDto,
	setEmailSchema,
	setPasswordSchema,
	type UpdateUserDto,
	type UserDto,
	type UserIdParamDto,
	type UserPageDto,
	updateUserSchema,
	userIdParamSchema,
	userPageSchema,
	userSchema,
} from "./schemas";
import { UsersService } from "./users.service";

@ApiTags("users")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
@Controller("users")
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	@Post()
	@Roles(Role.ADMIN)
	@ApiOperation({ summary: "Create a user (admins only)" })
	@SerializeOptions({ schema: userSchema })
	@ApiCreatedResponse({ standardSchema: userSchema })
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiForbiddenResponse({ description: "Caller is not an admin" })
	@ApiConflictResponse({ description: "Email already in use" })
	async create(
		@Body({ schema: createUserSchema }) dto: CreateUserDto,
	): Promise<UserDto> {
		return await this.usersService.create(dto);
	}

	@Get()
	@Roles(Role.ADMIN)
	@ApiOperation({ summary: "List users (admins only)" })
	@SerializeOptions({ schema: userPageSchema })
	@ApiOkResponse({ standardSchema: userPageSchema })
	@ApiBadRequestResponse({ description: "Invalid query parameters" })
	@ApiForbiddenResponse({ description: "Caller is not an admin" })
	async findAll(
		@Query({ schema: listUsersQuerySchema }) query: ListUsersQueryDto,
	): Promise<UserPageDto> {
		return await this.usersService.findAll(query);
	}

	// The "me" routes come before the ":id" ones, which would take "me" as an id.
	@Get("me")
	@ApiOperation({ summary: "Get your own account" })
	@SerializeOptions({ schema: userSchema })
	@ApiOkResponse({ standardSchema: userSchema })
	async findMe(@CurrentUser() actor: AuthenticatedUser): Promise<UserDto> {
		return await this.usersService.findOne({ actor, id: actor.userId });
	}

	@Patch("me/password")
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiOperation({
		summary: "Change your own password",
		description:
			"Ends the refresh token; the access token stays valid until it expires. A wrong `currentPassword` is a 400 `INVALID_CREDENTIALS`, not a 401, and counts as a failed login.",
	})
	@ApiNoContentResponse({ description: "Password changed" })
	@ApiBadRequestResponse({
		description: "Validation error, or a wrong current password",
	})
	@ApiTooManyAttempts()
	async changePassword(
		@CurrentUser() actor: AuthenticatedUser,
		@Ip() address: string | undefined,
		@Body({ schema: changePasswordSchema }) dto: ChangePasswordDto,
	): Promise<void> {
		await this.usersService.changeOwnPassword({ actor, address, dto });
	}

	@Patch("me/email")
	@ApiOperation({
		summary: "Change your own email",
		description:
			"The session stays open. A wrong `currentPassword` is a 400 `INVALID_CREDENTIALS`, not a 401, and counts as a failed login.",
	})
	@SerializeOptions({ schema: userSchema })
	@ApiOkResponse({ standardSchema: userSchema })
	@ApiBadRequestResponse({
		description: "Validation error, or a wrong current password",
	})
	@ApiConflictResponse({ description: "Email already in use" })
	@ApiTooManyAttempts()
	async changeEmail(
		@CurrentUser() actor: AuthenticatedUser,
		@Ip() address: string | undefined,
		@Body({ schema: changeEmailSchema }) dto: ChangeEmailDto,
	): Promise<UserDto> {
		return await this.usersService.changeOwnEmail({ actor, address, dto });
	}

	@Get(":id")
	@ApiOperation({
		summary: "Get user by ID (admins: anyone; users: themselves)",
	})
	@SerializeOptions({ schema: userSchema })
	@ApiOkResponse({ standardSchema: userSchema })
	@ApiBadRequestResponse({ description: "Invalid ID" })
	@ApiForbiddenResponse({
		description: "Not your account, whether or not the ID exists",
	})
	@ApiNotFoundResponse({ description: "User not found (admins only)" })
	async findOne(
		@CurrentUser() actor: AuthenticatedUser,
		@Param({ schema: userIdParamSchema }) params: UserIdParamDto,
	): Promise<UserDto> {
		return await this.usersService.findOne({ actor, id: params.id });
	}

	@Put(":id")
	@ApiOperation({
		summary: "Update user by ID (admins: anyone; users: themselves)",
		description:
			"Takes no `email` or `password`: they change with `PATCH /users/me/email`, `PATCH /users/me/password`, `PATCH /users/:id/email` and `PATCH /users/:id/password`.",
	})
	@SerializeOptions({ schema: userSchema })
	@ApiOkResponse({ standardSchema: userSchema })
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiForbiddenResponse({
		description: "Not your account, or a non-admin changing a role",
	})
	@ApiNotFoundResponse({ description: "User not found" })
	async update(
		@CurrentUser() actor: AuthenticatedUser,
		@Param({ schema: userIdParamSchema }) params: UserIdParamDto,
		@Body({ schema: updateUserSchema }) dto: UpdateUserDto,
	): Promise<UserDto> {
		return await this.usersService.update({ actor, id: params.id, dto });
	}

	@Patch(":id/password")
	@Roles(Role.ADMIN)
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiOperation({
		summary: "Set another person's password (admins only)",
		description:
			"Ends that person's refresh token; their access token stays valid until it expires.",
	})
	@ApiNoContentResponse({ description: "Password set" })
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiForbiddenResponse({
		description: "Caller is not an admin, or sent their own ID",
	})
	@ApiNotFoundResponse({ description: "User not found" })
	async setPassword(
		@CurrentUser() actor: AuthenticatedUser,
		@Param({ schema: userIdParamSchema }) params: UserIdParamDto,
		@Body({ schema: setPasswordSchema }) dto: SetPasswordDto,
	): Promise<void> {
		await this.usersService.setPassword({ actor, id: params.id, dto });
	}

	@Patch(":id/email")
	@Roles(Role.ADMIN)
	@ApiOperation({
		summary: "Set another person's email (admins only)",
		description: "That person's session stays open.",
	})
	@SerializeOptions({ schema: userSchema })
	@ApiOkResponse({ standardSchema: userSchema })
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiForbiddenResponse({
		description: "Caller is not an admin, or sent their own ID",
	})
	@ApiNotFoundResponse({ description: "User not found" })
	@ApiConflictResponse({ description: "Email already in use" })
	async setEmail(
		@CurrentUser() actor: AuthenticatedUser,
		@Param({ schema: userIdParamSchema }) params: UserIdParamDto,
		@Body({ schema: setEmailSchema }) dto: SetEmailDto,
	): Promise<UserDto> {
		return await this.usersService.setEmail({ actor, id: params.id, dto });
	}

	@Delete(":id")
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiOperation({
		summary: "Delete user by ID (admins: anyone; users: themselves)",
	})
	@ApiNoContentResponse({ description: "User deleted" })
	@ApiBadRequestResponse({ description: "Invalid ID" })
	@ApiForbiddenResponse({ description: "Not your account" })
	@ApiNotFoundResponse({ description: "User not found" })
	async remove(
		@CurrentUser() actor: AuthenticatedUser,
		@Param({ schema: userIdParamSchema }) params: UserIdParamDto,
	): Promise<void> {
		await this.usersService.delete({ actor, id: params.id });
	}
}
