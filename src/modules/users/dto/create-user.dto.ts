import { Role } from "@modules/users/repositories";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
	IsEmail,
	IsEnum,
	IsNotEmpty,
	IsOptional,
	IsString,
	MinLength,
} from "class-validator";

export class CreateUserDto {
	@ApiProperty({ description: "User email" })
	@IsEmail()
	@IsNotEmpty()
	email!: string;

	@ApiPropertyOptional({ description: "User name" })
	@IsString()
	@MinLength(1)
	@IsOptional()
	name?: string;

	@ApiProperty({ description: "User password", minLength: 8 })
	@IsString()
	@MinLength(8)
	password!: string;

	@ApiPropertyOptional({
		description: "User role. Only admins can set it.",
		enum: Role,
		default: Role.USER,
	})
	@IsEnum(Role)
	@IsOptional()
	role?: Role;
}
