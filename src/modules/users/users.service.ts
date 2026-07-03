import { Inject, Injectable } from "@nestjs/common";
import { hash } from "@node-rs/argon2";

import type { IUsersRepository } from "./repositories/users.repository.interface";
import { USERS_REPOSITORY } from "./repositories/users.repository.token";
import type {
	CreateUserDto,
	ListUsersQueryDto,
	UpdateUserDto,
} from "./schemas";

@Injectable()
export class UsersService {
	constructor(
		@Inject(USERS_REPOSITORY) private readonly repo: IUsersRepository,
	) {}

	async create(dto: CreateUserDto) {
		const password = await hash(dto.password);
		return this.repo.create({ ...dto, password });
	}

	findAll(query: ListUsersQueryDto) {
		return this.repo.findAll(query);
	}

	findOne(id: string) {
		return this.repo.findById(id);
	}

	findByEmail(email: string) {
		return this.repo.findByEmail(email);
	}

	async update(id: string, dto: UpdateUserDto) {
		const data: UpdateUserDto & { password?: string } = { ...dto };
		if (dto.password) {
			data.password = await hash(dto.password);
		}
		return this.repo.update(id, data);
	}

	updateRefreshToken(id: string, refreshToken: string | null) {
		return this.repo.updateRefreshToken(id, refreshToken);
	}
}
