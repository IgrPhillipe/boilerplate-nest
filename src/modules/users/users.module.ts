import { Module } from "@nestjs/common";

import { UsersPrismaRepository } from "@/infra/prisma/repositories/users.prisma.repository";
import { LoginAttemptsModule } from "@/modules/auth/login-attempts.module";

import { USERS_REPOSITORY } from "./repositories";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

@Module({
	imports: [LoginAttemptsModule],
	controllers: [UsersController],
	providers: [
		UsersService,
		{ provide: USERS_REPOSITORY, useClass: UsersPrismaRepository },
	],
	exports: [UsersService],
})
export class UsersModule {}
