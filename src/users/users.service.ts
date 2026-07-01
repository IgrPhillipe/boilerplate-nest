import { Injectable } from "@nestjs/common";
import { hash } from "@node-rs/argon2";

import { PrismaService } from "../prisma/prisma.service";
import { CreateUserDto } from "./schemas";

@Injectable()
export class UsersService {
	constructor(private prisma: PrismaService) {}

	async create(dto: CreateUserDto) {
		const hashedPassword = await hash(dto.password);
		return this.prisma.user.create({
			data: { ...dto, password: hashedPassword },
		});
	}

	findAll() {
		return this.prisma.user.findMany();
	}

	findOne(id: string) {
		return this.prisma.user.findUnique({ where: { id } });
	}

	findByEmail(email: string) {
		return this.prisma.user.findUnique({ where: { email } });
	}

	updateRefreshToken(id: string, refreshToken: string | null) {
		return this.prisma.user.update({ where: { id }, data: { refreshToken } });
	}
}
