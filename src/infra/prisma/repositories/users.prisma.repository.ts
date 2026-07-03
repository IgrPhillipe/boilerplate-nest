import { PrismaService } from "@infra/prisma/prisma.service";
import type {
	UserByEmailInput,
	UserByEmailOutput,
	UserCreateInput,
	UserCreateOutput,
	UserDetailInput,
	UserDetailOutput,
	UserListInput,
	UserListOutput,
	UsersRepository,
	UserUpdateInput,
	UserUpdateOutput,
	UserUpdateRefreshTokenInput,
	UserUpdateRefreshTokenOutput,
} from "@modules/users/repositories";
import { Injectable } from "@nestjs/common";

@Injectable()
export class UsersPrismaRepository implements UsersRepository {
	constructor(private readonly prisma: PrismaService) {}

	create(input: UserCreateInput): Promise<UserCreateOutput> {
		return this.prisma.user.create({ data: input });
	}

	list({ page, limit, search }: UserListInput): Promise<UserListOutput> {
		return this.prisma.user.findMany({
			skip: (page - 1) * limit,
			take: limit,
			orderBy: { createdAt: "desc" },
			where: search
				? {
						OR: [
							{ email: { contains: search, mode: "insensitive" } },
							{ name: { contains: search, mode: "insensitive" } },
						],
					}
				: undefined,
		});
	}

	detail({ id }: UserDetailInput): Promise<UserDetailOutput | null> {
		return this.prisma.user.findUnique({ where: { id } });
	}

	byEmail({ email }: UserByEmailInput): Promise<UserByEmailOutput | null> {
		return this.prisma.user.findUnique({ where: { email } });
	}

	updateRefreshToken({
		id,
		refreshToken,
	}: UserUpdateRefreshTokenInput): Promise<UserUpdateRefreshTokenOutput> {
		return this.prisma.user.update({
			where: { id },
			data: { refreshToken },
		});
	}

	update({ id, data }: UserUpdateInput): Promise<UserUpdateOutput> {
		return this.prisma.user.update({ where: { id }, data });
	}
}
