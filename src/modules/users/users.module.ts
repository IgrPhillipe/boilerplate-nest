import { Module } from "@nestjs/common";

import { UsersPrismaRepository } from "@/infra/prisma/repositories/users.prisma.repository";

import { USERS_REPOSITORY } from "./repositories";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

@Module({
	controllers: [UsersController],
	providers: [
		UsersService,
		{ provide: USERS_REPOSITORY, useClass: UsersPrismaRepository },
	],
	exports: [UsersService],
})
export class UsersModule {}
