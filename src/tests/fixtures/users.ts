import { hash } from "@node-rs/argon2";

import type { PrismaService } from "@/infra/prisma/prisma.service";
import type { Role } from "@/modules/users/repositories";

/** The password of every user a fixture creates. Fake, and never used outside tests. */
export const TEST_PASSWORD = "Fixture-password-1";

/** Saves a user with `TEST_PASSWORD` in the test database. */
export const createUser = async (
	prisma: PrismaService,
	data: { email: string; role?: Role; name?: string },
) =>
	prisma.user.create({
		data: { ...data, password: await hash(TEST_PASSWORD) },
	});
