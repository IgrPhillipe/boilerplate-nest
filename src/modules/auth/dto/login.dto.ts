import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsString, MinLength } from "class-validator";

export class LoginDto {
	@ApiProperty({ description: "User email" })
	@IsEmail()
	@IsNotEmpty()
	email!: string;

	@ApiProperty({ description: "User password" })
	@IsString()
	@MinLength(1)
	password!: string;
}
