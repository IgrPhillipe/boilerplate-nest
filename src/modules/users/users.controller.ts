import { CurrentUser, Roles } from "@common/decorators";
import type { AuthenticatedUser } from "@modules/auth/types";
import { Role } from "@modules/users/repositories";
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
	@ApiOperation({ summary: "List users" })
	@SerializeOptions({ schema: userPageSchema })
	@ApiOkResponse({ standardSchema: userPageSchema })
	@ApiBadRequestResponse({ description: "Invalid query parameters" })
	async findAll(
		@Query({ schema: listUsersQuerySchema }) query: ListUsersQueryDto,
	): Promise<UserPageDto> {
		return await this.usersService.findAll(
			query.page,
			query.limit,
			query.search ?? "",
		);
	}

	@Get(":id")
	@ApiOperation({ summary: "Get user by ID" })
	@SerializeOptions({ schema: userSchema })
	@ApiOkResponse({ standardSchema: userSchema })
	@ApiNotFoundResponse({ description: "User not found" })
	async findOne(
		@Param({ schema: userIdParamSchema }) params: UserIdParamDto,
	): Promise<UserDto> {
		return await this.usersService.findOne(params.id);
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
		return await this.usersService.update(actor, params.id, dto);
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
		await this.usersService.delete(actor, params.id);
	}
}
