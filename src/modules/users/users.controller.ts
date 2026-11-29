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
} from "@nestjs/common";
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiCreatedResponse,
	ApiNoContentResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiParam,
	ApiTags,
	ApiUnauthorizedResponse,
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
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
@Controller("users")
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	@Post()
	@ApiOperation({ summary: "Create a user" })
	@ApiCreatedResponse({ type: UserDto })
	@ApiBadRequestResponse({ description: "Validation error" })
	async create(@Body() dto: CreateUserDto): Promise<UserDto> {
		return await this.usersService.create(dto);
	}

	@Get()
	@ApiOperation({ summary: "List all users" })
	@ApiOkResponse({ type: UserDto, isArray: true })
	@ApiBadRequestResponse({ description: "Invalid query parameters" })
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
	@ApiBadRequestResponse({ description: "Invalid UUID" })
	@ApiNotFoundResponse({ description: "User not found" })
	async findOne(@Param() params: UserIdParamDto): Promise<UserDto> {
		return await this.usersService.findOne(params.id);
	}

	@Put(":id")
	@ApiOperation({ summary: "Update user by ID" })
	@ApiParam({ name: "id", description: "User ID" })
	@ApiOkResponse({ type: UserDto })
	@ApiBadRequestResponse({ description: "Validation error" })
	@ApiNotFoundResponse({ description: "User not found" })
	async update(
		@Param() params: UserIdParamDto,
		@Body() dto: UpdateUserDto,
	): Promise<UserDto> {
		return await this.usersService.update(params.id, dto);
	}

	@Delete(":id")
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiOperation({ summary: "Delete user by ID" })
	@ApiParam({ name: "id", description: "User ID" })
	@ApiNoContentResponse({ description: "User deleted" })
	@ApiNotFoundResponse({ description: "User not found" })
	async remove(@Param() params: UserIdParamDto): Promise<void> {
		await this.usersService.delete(params.id);
	}
}
