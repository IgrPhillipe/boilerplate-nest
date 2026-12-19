import type {
	CreateUserData,
	UpdateUserData,
	User,
	UserRecord,
} from "@/modules/users/repositories";
import type { CreateUserDto, UpdateUserDto } from "@/modules/users/schemas";

export const UserMapper = {
	toDomain(record: UserRecord): User {
		return {
			id: record.id,
			email: record.email,
			name: record.name,
			role: record.role,
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
		};
	},

	toCreateData({
		dto,
		passwordHash,
	}: {
		dto: CreateUserDto;
		passwordHash: string;
	}): CreateUserData {
		return {
			email: dto.email,
			name: dto.name,
			password: passwordHash,
			role: dto.role,
		};
	},

	toUpdateData(dto: UpdateUserDto): UpdateUserData["data"] {
		return {
			email: dto.email,
			name: dto.name,
			role: dto.role,
		};
	},
};
