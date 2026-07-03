import type {
	CreateUserRepositoryInput,
	FindAllRepositoryInput,
	FindAllRepositoryOutput,
	UpdateUserRepositoryInput,
	UserEntity,
	UserPublicEntity,
} from "./dtos";

export interface IUsersRepository {
	create(input: CreateUserRepositoryInput): Promise<UserEntity>;
	findAll(input: FindAllRepositoryInput): Promise<FindAllRepositoryOutput>;
	findById(id: string): Promise<UserEntity | null>;
	findByEmail(email: string): Promise<UserEntity | null>;
	update(
		id: string,
		input: UpdateUserRepositoryInput,
	): Promise<UserPublicEntity>;
	updateRefreshToken(id: string, refreshToken: string | null): Promise<void>;
}
