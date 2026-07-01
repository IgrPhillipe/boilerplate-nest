import { Injectable } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service";
import { CreateUserDto } from "./schemas";

@Injectable()
export class UsersService {
	constructor(private prisma: PrismaService) {}

	create(dto: CreateUserDto) {
		return this.prisma.user.create({ data: dto });
	}

	findAll() {
		return this.prisma.user.findMany();
	}

	findOne(id: string) {
		return this.prisma.user.findUnique({ where: { id } });
	}
}
