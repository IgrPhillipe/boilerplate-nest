import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import {
	ApiOperation,
	ApiParam,
	ApiResponse,
	ApiTags,
} from "@nestjs/swagger";

import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { CreateUserDto } from "./schemas";
import { createUserSchema } from "./schemas";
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
	@ApiOperation({ summary: "List all users" })
	@ApiResponse({ status: 200, description: "Array of users" })
	findAll() {
		return this.usersService.findAll();
	}

	@Get(":id")
	@ApiOperation({ summary: "Get user by ID" })
	@ApiParam({ name: "id", description: "User CUID" })
	@ApiResponse({ status: 200, description: "User found" })
	@ApiResponse({ status: 404, description: "User not found" })
	findOne(@Param("id") id: string) {
		return this.usersService.findOne(id);
	}
}
