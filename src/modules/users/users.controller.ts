import { ZodValidationPipe } from "@common/pipes/zod-validation.pipe";
import { Body, Controller, Get, Param, Post, Put, Query } from "@nestjs/common";
import {
	ApiOperation,
	ApiParam,
	ApiQuery,
	ApiResponse,
	ApiTags,
} from "@nestjs/swagger";

import type {
	CreateUserDto,
	ListUsersQueryDto,
	UpdateUserDto,
} from "./schemas";
import {
	createUserSchema,
	listUsersQuerySchema,
	updateUserSchema,
} from "./schemas";
import { UsersService } from "./users.service";

@ApiTags("users")
@Controller("users")
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	@Post()
	@ApiOperation({ summary: "Create a user" })
	@ApiResponse({ status: 201, description: "User created" })
	create(@Body(new ZodValidationPipe(createUserSchema)) dto: CreateUserDto) {
		return this.usersService.create(dto);
	}

	@Get()
	@ApiOperation({ summary: "List users with pagination" })
	@ApiQuery({ name: "page", required: false, type: Number })
	@ApiQuery({ name: "limit", required: false, type: Number })
	@ApiQuery({ name: "search", required: false, type: String })
	@ApiResponse({ status: 200, description: "Paginated list of users" })
	findAll(
		@Query(new ZodValidationPipe(listUsersQuerySchema))
		query: ListUsersQueryDto,
	) {
		return this.usersService.findAll(query);
	}

	@Get(":id")
	@ApiOperation({ summary: "Get user by ID" })
	@ApiParam({ name: "id", description: "User CUID" })
	@ApiResponse({ status: 200, description: "User found" })
	@ApiResponse({ status: 404, description: "User not found" })
	findOne(@Param("id") id: string) {
		return this.usersService.findOne(id);
	}

	@Put(":id")
	@ApiOperation({ summary: "Update user" })
	@ApiParam({ name: "id", description: "User CUID" })
	@ApiResponse({ status: 200, description: "User updated" })
	@ApiResponse({ status: 404, description: "User not found" })
	update(
		@Param("id") id: string,
		@Body(new ZodValidationPipe(updateUserSchema)) dto: UpdateUserDto,
	) {
		return this.usersService.update(id, dto);
	}
}
