import { Injectable } from "@nestjs/common";

import { PrismaService } from "@/infra/prisma/prisma.service";
import type {
	CreateUserData,
	FindByEmailParams,
	ListUsersParams,
	UpdateIfPasswordData,
	UpdateRefreshTokenData,
	UpdateUserData,
	User,
	UserRecord,
	UsersRepository,
} from "@/modules/users/repositories";

@Injectable()
export class UsersPrismaRepository implements UsersRepository {
	constructor(private readonly prisma: PrismaService) {}

	create(data: CreateUserData): Promise<UserRecord> {
		return this.prisma.user.create({ data });
	}

	async list({
		page,
		limit,
		search,
	}: ListUsersParams): Promise<{ data: User[]; total: number }> {
		const where = {
			deletedAt: null,
			...(search && {
				OR: [
					{ email: { contains: search, mode: "insensitive" as const } },
					{ name: { contains: search, mode: "insensitive" as const } },
				],
			}),
		};

		const [data, total] = await this.prisma.$transaction([
			this.prisma.user.findMany({
				skip: (page - 1) * limit,
				take: limit,
				orderBy: { createdAt: "desc" },
				where,
				omit: { password: true, refreshToken: true, deletedAt: true },
			}),
			this.prisma.user.count({ where }),
		]);

		return { data, total };
	}

	detail(id: string): Promise<UserRecord | null> {
		return this.prisma.user.findFirst({
			where: { id, deletedAt: null },
		});
	}

	byEmail({ email }: FindByEmailParams): Promise<UserRecord | null> {
		return this.prisma.user.findFirst({
			where: { email, deletedAt: null },
		});
	}

	updateRefreshToken({
		id,
		refreshToken,
	}: UpdateRefreshTokenData): Promise<UserRecord> {
		return this.prisma.user.update({
			where: { id },
			data: { refreshToken },
		});
	}

	update({ id, data }: UpdateUserData): Promise<UserRecord> {
		return this.prisma.user.update({
			where: { id },
			data,
		});
	}

	async updateIfPassword({
		id,
		password,
		data,
	}: UpdateIfPasswordData): Promise<UserRecord | null> {
		// One statement, so Postgres checks the hash again after waiting for
		// another change of the same row.
		const [record] = await this.prisma.user.updateManyAndReturn({
			where: { id, password, deletedAt: null },
			data,
		});
		return record ?? null;
	}

	async delete(id: string): Promise<void> {
		await this.prisma.user.update({
			where: { id },
			data: { deletedAt: new Date(), refreshToken: null },
		});
	}
}
