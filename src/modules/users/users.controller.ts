import { Body, Controller, Get, Param, Post, Put, Query } from "@nestjs/common";
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from "@nestjs/swagger";

import {
	CreateUserDto,
	ListUsersQueryDto,
	UpdateUserDto,
	UserIdParamDto,
} from "./dto";
import {
	UserCreateOutput,
	UserDetailOutput,
	UserListOutput,
	UserUpdateOutput,
} from "./repositories";
import { UsersService } from "./users.service";

@ApiTags("users")
@Controller("users")
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	@Post()
	@ApiOperation({ summary: "Create a user" })
	@ApiResponse({ status: 201, description: "User created" })
	async create(@Body() dto: CreateUserDto): Promise<UserCreateOutput> {
		return await this.usersService.create(dto);
	}

	@Get()
	@ApiOperation({ summary: "List all users" })
	@ApiResponse({ status: 200, description: "Array of users" })
	async findAll(@Query() query: ListUsersQueryDto): Promise<UserListOutput> {
		return await this.usersService.findAll(
			query.page,
			query.limit,
			query.search ?? "",
		);
	}

	@Get(":id")
	@ApiOperation({ summary: "Get user by ID" })
	@ApiParam({ name: "id", description: "User ID" })
	@ApiResponse({ status: 200, description: "User found" })
	@ApiResponse({ status: 404, description: "User not found" })
	async findOne(@Param() params: UserIdParamDto): Promise<UserDetailOutput> {
		return await this.usersService.findOne(params.id);
	}

	@Put(":id")
	@ApiOperation({ summary: "Update user by ID" })
	@ApiParam({ name: "id", description: "User ID" })
	@ApiResponse({ status: 200, description: "User updated" })
	@ApiResponse({ status: 404, description: "User not found" })
	async update(
		@Param() params: UserIdParamDto,
		@Body() dto: UpdateUserDto,
	): Promise<UserUpdateOutput> {
		return await this.usersService.update(params.id, dto);
	}
}
