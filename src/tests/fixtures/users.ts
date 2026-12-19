import { hash } from "@node-rs/argon2";

import type { PrismaService } from "@/infra/prisma/prisma.service";
import type { AuthenticatedUser } from "@/modules/auth/types";
import type { Role, UserRecord } from "@/modules/users/repositories";

import { NOW } from "./clock";

/** The password of every user a fixture creates. Fake, and never used outside tests. */
export const TEST_PASSWORD = "Fixture-password-1";

/** A stored user, as the repository returns it. */
export const buildUserRecord = (
	overrides: Partial<UserRecord> = {},
): UserRecord => ({
	id: "user-1",
	email: "user@example.com",
	name: "Sample User",
	password: "fixture-password-hash",
	role: "USER",
	refreshToken: "fixture-refresh-token-hash",
	createdAt: NOW,
	updatedAt: NOW,
	deletedAt: null,
	...overrides,
});

/** The signed-in caller, as the JWT access strategy puts it on the request. */
export const buildActor = (
	overrides: Partial<AuthenticatedUser> = {},
): AuthenticatedUser => ({
	userId: "user-1",
	email: "user@example.com",
	role: "USER",
	...overrides,
});

/** Saves a user with `TEST_PASSWORD` in the test database. */
export const createUser = async (
	prisma: PrismaService,
	data: { email: string; role?: Role; name?: string },
) =>
	prisma.user.create({
		data: { ...data, password: await hash(TEST_PASSWORD) },
	});
