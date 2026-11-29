import { Role } from "@modules/users/repositories";
import { ApiProperty } from "@nestjs/swagger";

export class UserDto {
	@ApiProperty() id!: string;
	@ApiProperty() email!: string;
	@ApiProperty({ type: String, nullable: true }) name!: string | null;
	@ApiProperty({ enum: Role }) role!: Role;
	@ApiProperty() createdAt!: Date;
	@ApiProperty() updatedAt!: Date;
}

export class UserPageDto {
	@ApiProperty({ type: [UserDto] }) data!: UserDto[];
	@ApiProperty({ description: "Total users matching the search" })
	total!: number;
}
