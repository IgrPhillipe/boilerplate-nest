import type {
	CreateUserData,
	UpdateUserData,
	User,
	UserRecord,
} from "@modules/users/repositories";

import type { CreateUserDto, UpdateUserDto } from "../dto";

export const UserMapper = {
	toDomain(record: UserRecord): User {
		return {
			id: record.id,
			email: record.email,
			name: record.name,
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
		};
	},

	toCreateData(dto: CreateUserDto, passwordHash: string): CreateUserData {
		return {
			email: dto.email,
			name: dto.name,
			password: passwordHash,
		};
	},

	toUpdateData(dto: UpdateUserDto): UpdateUserData["data"] {
		return {
			email: dto.email,
			name: dto.name,
		};
	},
};
