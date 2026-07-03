import { Body, Controller, Get, Param, Post, Put, Query } from "@nestjs/common";
import {
	ApiCreatedResponse,
	ApiOkResponse,
	ApiOperation,
	ApiParam,
	ApiResponse,
	ApiTags,
} from "@nestjs/swagger";

import {
	CreateUserDto,
	ListUsersQueryDto,
	UpdateUserDto,
	UserDto,
	UserIdParamDto,
} from "./dto";
import { UsersService } from "./users.service";

@ApiTags("users")
@Controller("users")
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	@Post()
	@ApiOperation({ summary: "Create a user" })
	@ApiCreatedResponse({ type: UserDto })
	async create(@Body() dto: CreateUserDto): Promise<UserDto> {
		return await this.usersService.create(dto);
	}

	@Get()
	@ApiOperation({ summary: "List all users" })
	@ApiOkResponse({ type: UserDto, isArray: true })
	async findAll(
		@Query() query: ListUsersQueryDto,
	): Promise<{ data: UserDto[]; total: number }> {
		return await this.usersService.findAll(
			query.page,
			query.limit,
			query.search ?? "",
		);
	}

	@Get(":id")
	@ApiOperation({ summary: "Get user by ID" })
	@ApiParam({ name: "id", description: "User ID" })
	@ApiOkResponse({ type: UserDto })
	@ApiResponse({ status: 404, description: "User not found" })
	async findOne(@Param() params: UserIdParamDto): Promise<UserDto> {
		return await this.usersService.findOne(params.id);
	}

	@Put(":id")
	@ApiOperation({ summary: "Update user by ID" })
	@ApiParam({ name: "id", description: "User ID" })
	@ApiOkResponse({ type: UserDto })
	@ApiResponse({ status: 404, description: "User not found" })
	async update(
		@Param() params: UserIdParamDto,
		@Body() dto: UpdateUserDto,
	): Promise<UserDto> {
		return await this.usersService.update(params.id, dto);
	}
}
