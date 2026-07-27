import type {
	CreateUserData,
	FindByEmailParams,
	ListUsersParams,
	UpdateRefreshTokenData,
	UpdateUserData,
	User,
	UserRecord,
} from "./types";

export interface UsersRepository {
	create(data: CreateUserData): Promise<UserRecord>;
	list(params: ListUsersParams): Promise<{ data: User[]; total: number }>;
	detail(id: string): Promise<UserRecord | null>;
	byEmail(params: FindByEmailParams): Promise<UserRecord | null>;
	update(data: UpdateUserData): Promise<UserRecord>;
	updateRefreshToken(data: UpdateRefreshTokenData): Promise<UserRecord>;
	delete(id: string): Promise<void>;
}
