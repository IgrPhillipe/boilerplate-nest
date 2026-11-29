import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString } from "class-validator";

export class UserIdParamDto {
	@ApiProperty({ description: "User ID (cuid)" })
	@IsString()
	@IsNotEmpty()
	id!: string;
}
