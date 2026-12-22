import { ForbiddenException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { verify } from "@node-rs/argon2";
import { beforeEach, describe, expect, type Mock, test, vi } from "vitest";

import {
	USERS_REPOSITORY,
	type UsersRepository,
} from "@/modules/users/repositories";
import { buildActor, buildUserRecord } from "@/tests/fixtures/users";

import { UsersService } from "./users.service";

const record = buildUserRecord({ id: "user-1" });
const self = buildActor({ userId: "user-1" });
const other = buildActor({ userId: "user-2", email: "other@example.com" });
const admin = buildActor({
	userId: "admin-1",
	email: "admin@example.com",
	role: "ADMIN",
});

describe("UsersService", () => {
	let service: UsersService;
	let repository: { [K in keyof UsersRepository]: Mock<UsersRepository[K]> };

	beforeEach(async () => {
		repository = {
			create: vi.fn().mockResolvedValue(record),
			list: vi.fn(),
			detail: vi.fn().mockResolvedValue(record),
			byEmail: vi.fn(),
			updateRefreshToken: vi.fn(),
			update: vi.fn().mockResolvedValue(record),
			delete: vi.fn(),
		};

		const moduleRef = await Test.createTestingModule({
			providers: [
				UsersService,
				{ provide: USERS_REPOSITORY, useValue: repository },
			],
		}).compile();

		service = moduleRef.get(UsersService);
	});

	describe("findOne", () => {
		test("leaves the password and refresh token out of the user it returns", async () => {
			const user = await service.findOne({ actor: self, id: record.id });

			expect(user).not.toHaveProperty("password");
			expect(user).not.toHaveProperty("refreshToken");
			expect(user).not.toHaveProperty("deletedAt");
		});

		test("refuses someone else's account without looking it up", async () => {
			const read = service.findOne({ actor: other, id: record.id });

			await expect(read).rejects.toBeInstanceOf(ForbiddenException);
			expect(repository.detail).not.toHaveBeenCalled();
		});
	});

	describe("findByEmail", () => {
		test("looks for the stored form of the email", async () => {
			await service.findByEmail(" User@Example.com ");

			expect(repository.byEmail).toHaveBeenCalledWith({
				email: "user@example.com",
			});
		});
	});

	describe("create", () => {
		test("saves a hash of the password instead of the password", async () => {
			await service.create({
				email: record.email,
				name: "Sample User",
				password: "Fixture-password-1",
			});

			const [saved] = repository.create.mock.calls[0];
			expect(saved.password).not.toBe("Fixture-password-1");
			await expect(verify(saved.password, "Fixture-password-1")).resolves.toBe(
				true,
			);
		});
	});

	describe("update", () => {
		test("saves the change when users edit their own account", async () => {
			await service.update({
				actor: self,
				id: record.id,
				dto: { name: "Renamed User" },
			});

			expect(repository.update).toHaveBeenCalledWith({
				id: record.id,
				data: { email: undefined, name: "Renamed User", role: undefined },
			});
		});

		test("saves a new role when an admin edits another user", async () => {
			await service.update({
				actor: admin,
				id: record.id,
				dto: { role: "ADMIN" },
			});

			const [{ data }] = repository.update.mock.calls[0];
			expect(data.role).toBe("ADMIN");
		});

		test("rejects the change when users edit someone else's account", async () => {
			const update = service.update({
				actor: other,
				id: record.id,
				dto: { name: "Renamed User" },
			});

			await expect(update).rejects.toBeInstanceOf(ForbiddenException);
			expect(repository.update).not.toHaveBeenCalled();
		});

		test("rejects a role change when users edit their own account", async () => {
			const update = service.update({
				actor: self,
				id: record.id,
				dto: { role: "ADMIN" },
			});

			await expect(update).rejects.toBeInstanceOf(ForbiddenException);
			expect(repository.update).not.toHaveBeenCalled();
		});

		test("saves a hash and clears the refresh token when the password changes", async () => {
			await service.update({
				actor: self,
				id: record.id,
				dto: { password: "Fixture-password-2" },
			});

			const [{ data }] = repository.update.mock.calls[0];
			expect(data.refreshToken).toBeNull();
			await expect(verify(data.password!, "Fixture-password-2")).resolves.toBe(
				true,
			);
		});
	});

	describe("delete", () => {
		test("deletes the account when users delete their own", async () => {
			await service.delete({ actor: self, id: record.id });

			expect(repository.delete).toHaveBeenCalledWith(record.id);
		});

		test("rejects the deletion when users delete someone else's account", async () => {
			const deletion = service.delete({ actor: other, id: record.id });

			await expect(deletion).rejects.toBeInstanceOf(ForbiddenException);
			expect(repository.delete).not.toHaveBeenCalled();
		});
	});
});
