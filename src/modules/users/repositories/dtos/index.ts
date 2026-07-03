export type CreateUserRepositoryInput = {
	email: string;
	name?: string | null;
	password: string;
};

export type UpdateUserRepositoryInput = {
	email?: string;
	name?: string | null;
	password?: string;
};

export type FindAllRepositoryInput = {
	page?: number;
	limit?: number;
	search?: string;
};

export type FindAllRepositoryOutput = {
	data: UserPublicEntity[];
	total: number;
	page: number;
	limit: number;
};

export type UserEntity = {
	id: string;
	email: string;
	name: string | null;
	password: string;
	refreshToken: string | null;
	createdAt: Date;
	updatedAt: Date;
};

export type UserPublicEntity = Omit<UserEntity, "password" | "refreshToken">;
