import type {
	UserByEmailInput,
	UserByEmailOutput,
	UserCreateInput,
	UserCreateOutput,
	UserDetailInput,
	UserDetailOutput,
	UserListInput,
	UserListOutput,
	UserUpdateInput,
	UserUpdateOutput,
	UserUpdateRefreshTokenInput,
	UserUpdateRefreshTokenOutput,
} from "./dtos";

export interface UsersRepository {
	create(input: UserCreateInput): Promise<UserCreateOutput>;
	list(input: UserListInput): Promise<UserListOutput>;
	detail(input: UserDetailInput): Promise<UserDetailOutput | null>;
	byEmail(input: UserByEmailInput): Promise<UserByEmailOutput | null>;
	update(input: UserUpdateInput): Promise<UserUpdateOutput>;
	updateRefreshToken(
		input: UserUpdateRefreshTokenInput,
	): Promise<UserUpdateRefreshTokenOutput>;
}
