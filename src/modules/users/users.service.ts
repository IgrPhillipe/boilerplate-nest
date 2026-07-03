import {
	USERS_REPOSITORY,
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

	async create(dto: CreateUserDto) {
		const hashedPassword = await hash(dto.password);
		return this.usersRepository.create({
			email: dto.email,
			name: dto.name,
			password: hashedPassword,
		});
	}

	findAll(page: number, limit: number, search: string) {
		return this.usersRepository.list({
			page,
			limit,
			search: search || undefined,
		});
	}

	async findOne(id: string) {
		const user = await this.usersRepository.detail({ id });

		if (!user) {
			throw new NotFoundException("User not found");
		}

		return user;
	}

	findByEmail(email: string) {
		return this.usersRepository.byEmail({ email });
	}

	updateRefreshToken(id: string, refreshToken: string | null) {
		return this.usersRepository.updateRefreshToken({ id, refreshToken });
	}

	update(id: string, dto: UpdateUserDto) {
		return this.usersRepository.update({ id, data: dto });
	}
}
