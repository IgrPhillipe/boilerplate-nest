import {
	USERS_REPOSITORY,
	type User,
	type UserRecord,
	type UsersRepository,
} from "@modules/users/repositories";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { hash } from "@node-rs/argon2";

import { CreateUserDto, UpdateUserDto } from "./dto";
import { UserMapper } from "./mappers";

@Injectable()
export class UsersService {
	constructor(
		@Inject(USERS_REPOSITORY)
		private readonly usersRepository: UsersRepository,
	) {}

	async create(dto: CreateUserDto): Promise<User> {
		const passwordHash = await hash(dto.password);
		const record = await this.usersRepository.create(
			UserMapper.toCreateData(dto, passwordHash),
		);
		return UserMapper.toDomain(record);
	}

	findAll(
		page: number,
		limit: number,
		search: string,
	): Promise<{ data: User[]; total: number }> {
		return this.usersRepository.list({
			page,
			limit,
			search: search || undefined,
		});
	}

	async findOne(id: string): Promise<User> {
		const record = await this.usersRepository.detail(id);

		if (!record) {
			throw new NotFoundException("User not found");
		}

		return UserMapper.toDomain(record);
	}

	findByIdForAuth(id: string): Promise<UserRecord | null> {
		return this.usersRepository.detail(id);
	}

	findByEmail(email: string): Promise<UserRecord | null> {
		return this.usersRepository.byEmail({ email });
	}

	updateRefreshToken(
		id: string,
		refreshToken: string | null,
	): Promise<UserRecord> {
		return this.usersRepository.updateRefreshToken({ id, refreshToken });
	}

	async update(id: string, dto: UpdateUserDto): Promise<User> {
		await this.findOne(id);
		const data = UserMapper.toUpdateData(dto);
		if (dto.password) {
			data.password = await hash(dto.password);
		}
		const record = await this.usersRepository.update({ id, data });
		return UserMapper.toDomain(record);
	}

	async delete(id: string): Promise<void> {
		await this.findOne(id);
		await this.usersRepository.delete(id);
	}
}
