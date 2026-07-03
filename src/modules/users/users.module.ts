import { UsersPrismaRepository } from "@infra/prisma/repositories/users.prisma.repository";
import { Module } from "@nestjs/common";

import { USERS_REPOSITORY } from "./repositories/users.repository.token";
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
