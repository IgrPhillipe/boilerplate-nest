import {
	USERS_REPOSITORY,
	type User,
	type UserRecord,
	type UsersRepository,
} from "@modules/users/repositories";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { hash } from "@node-rs/argon2";

import { CreateUserDto, UpdateUserDto } from "./dto";

@Injectable()
export class UsersService {
	constructor(
		@Inject(USERS_REPOSITORY)
		private readonly usersRepository: UsersRepository,
	) {}

	async create(dto: CreateUserDto): Promise<User> {
		const hashedPassword = await hash(dto.password);
		const record = await this.usersRepository.create({
			email: dto.email,
			name: dto.name,
			password: hashedPassword,
		});
		const { password, refreshToken, ...user } = record;
		return user;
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

		const { password, refreshToken, ...user } = record;
		return user;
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
		const record = await this.usersRepository.update({ id, data: dto });
		const { password, refreshToken, ...user } = record;
		return user;
	}
}
