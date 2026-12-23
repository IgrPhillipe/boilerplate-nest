import type { User, UserRecord } from "@/modules/users/repositories";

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
};
