import type { Role, UserRecord } from "./user.record";

export type User = Omit<UserRecord, "password" | "refreshToken" | "deletedAt">;

export type CreateUserData = {
	email: string;
	name?: string | null;
	password: string;
	role?: Role;
};

export type UpdateUserData = {
	id: string;
	data: Partial<
		Pick<UserRecord, "email" | "name" | "password" | "role" | "refreshToken">
	>;
};

/** `password` is the stored hash the change was allowed with. */
export type UpdateIfPasswordData = UpdateUserData &
	Pick<UserRecord, "password">;

export type ListUsersParams = {
	page: number;
	limit: number;
	search?: string;
};

export type FindByEmailParams = Pick<UserRecord, "email">;

export type UpdateRefreshTokenData = Pick<UserRecord, "id" | "refreshToken">;
