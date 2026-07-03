import type {
	CreateUserRepositoryInput,
	FindAllRepositoryInput,
	FindAllRepositoryOutput,
	UpdateUserRepositoryInput,
	UserEntity,
	UserPublicEntity,
} from "@modules/users/repositories/dtos";
import type { IUsersRepository } from "@modules/users/repositories/users.repository.interface";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../prisma.service";

@Injectable()
export class UsersPrismaRepository implements IUsersRepository {
	constructor(private readonly prisma: PrismaService) {}

	async create(input: CreateUserRepositoryInput): Promise<UserEntity> {
		return this.prisma.user.create({ data: input });
	}

	async findAll(
		input: FindAllRepositoryInput,
	): Promise<FindAllRepositoryOutput> {
		const page = input.page ?? 1;
		const limit = input.limit ?? 10;
		const skip = (page - 1) * limit;

		const where = input.search
			? {
					OR: [
						{ email: { contains: input.search, mode: "insensitive" as const } },
						{ name: { contains: input.search, mode: "insensitive" as const } },
					],
				}
			: undefined;

		const [data, total] = await this.prisma.$transaction([
			this.prisma.user.findMany({
				where,
				skip,
				take: limit,
				select: {
					id: true,
					email: true,
					name: true,
					createdAt: true,
					updatedAt: true,
				},
				orderBy: { createdAt: "desc" },
			}),
			this.prisma.user.count({ where }),
		]);

		return { data: data as UserPublicEntity[], total, page, limit };
	}

	async findById(id: string): Promise<UserEntity | null> {
		return this.prisma.user.findUnique({ where: { id } });
	}

	async findByEmail(email: string): Promise<UserEntity | null> {
		return this.prisma.user.findUnique({ where: { email } });
	}

	async update(
		id: string,
		input: UpdateUserRepositoryInput,
	): Promise<UserPublicEntity> {
		return this.prisma.user.update({
			where: { id },
			data: input,
			select: {
				id: true,
				email: true,
				name: true,
				createdAt: true,
				updatedAt: true,
			},
		});
	}

	async updateRefreshToken(
		id: string,
		refreshToken: string | null,
	): Promise<void> {
		await this.prisma.user.update({ where: { id }, data: { refreshToken } });
	}
}
