import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Max, Min } from "class-validator";

export const MAX_PAGE_SIZE = 100;

export class ListUsersQueryDto {
	@ApiPropertyOptional({ default: 1, minimum: 1 })
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@IsOptional()
	page: number = 1;

	@ApiPropertyOptional({ default: 10, minimum: 1, maximum: MAX_PAGE_SIZE })
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(MAX_PAGE_SIZE)
	@IsOptional()
	limit: number = 10;

	@ApiPropertyOptional()
	@IsString()
	@IsOptional()
	search?: string;
}
