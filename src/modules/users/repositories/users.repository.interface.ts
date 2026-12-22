import type {
	CreateUserData,
	FindByEmailParams,
	ListUsersParams,
	UpdateIfPasswordData,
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
	/** Changes nothing and returns null once the stored hash is another one. */
	updateIfPassword(data: UpdateIfPasswordData): Promise<UserRecord | null>;
	updateRefreshToken(data: UpdateRefreshTokenData): Promise<UserRecord>;
	delete(id: string): Promise<void>;
}
