import type { UserRecord } from "./user.record";

export type User = Omit<UserRecord, "password" | "refreshToken" | "deletedAt">;

export type CreateUserData = {
	email: string;
	name?: string;
	password: string;
};

export type UpdateUserData = {
	id: string;
	data: Partial<Pick<UserRecord, "email" | "name" | "password">>;
};

export type ListUsersParams = {
	page: number;
	limit: number;
	search?: string;
};

export type FindByEmailParams = Pick<UserRecord, "email">;

export type UpdateRefreshTokenData = Pick<UserRecord, "id" | "refreshToken">;
