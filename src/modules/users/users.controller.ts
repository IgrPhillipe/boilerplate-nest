import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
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
import type { AuthenticatedUser } from "@/modules/auth/types";
import { Role } from "@/modules/users/repositories";

import {
	type CreateUserDto,
	createUserSchema,
	type ListUsersQueryDto,
	listUsersQuerySchema,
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

	@Get(":id")
	@ApiOperation({
		summary: "Get user by ID (admins: anyone; users: themselves)",
	})
	@SerializeOptions({ schema: userSchema })
	@ApiOkResponse({ standardSchema: userSchema })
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
	})
	@SerializeOptions({ schema: userSchema })
	@ApiOkResponse({ standardSchema: userSchema })
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiForbiddenResponse({
		description: "Not your account, or a non-admin changing a role",
	})
	@ApiNotFoundResponse({ description: "User not found" })
	@ApiConflictResponse({ description: "Email already in use" })
	async update(
		@CurrentUser() actor: AuthenticatedUser,
		@Param({ schema: userIdParamSchema }) params: UserIdParamDto,
		@Body({ schema: updateUserSchema }) dto: UpdateUserDto,
	): Promise<UserDto> {
		return await this.usersService.update({ actor, id: params.id, dto });
	}

	@Delete(":id")
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiOperation({
		summary: "Delete user by ID (admins: anyone; users: themselves)",
	})
	@ApiNoContentResponse({ description: "User deleted" })
	@ApiForbiddenResponse({ description: "Not your account" })
	@ApiNotFoundResponse({ description: "User not found" })
	async remove(
		@CurrentUser() actor: AuthenticatedUser,
		@Param({ schema: userIdParamSchema }) params: UserIdParamDto,
	): Promise<void> {
		await this.usersService.delete({ actor, id: params.id });
	}
}
