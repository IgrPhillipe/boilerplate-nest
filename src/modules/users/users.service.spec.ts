import { ForbiddenException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { hash, verify } from "@node-rs/argon2";
import { beforeEach, describe, expect, type Mock, test, vi } from "vitest";

import type { Env } from "@/config";
import { LoginAttempts } from "@/modules/auth/login-attempts.service";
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
			updateIfPassword: vi.fn().mockResolvedValue(record),
			updateRefreshToken: vi.fn(),
			update: vi.fn().mockResolvedValue(record),
			delete: vi.fn(),
		};

		const loginAttempts = new LoginAttempts(
			new ConfigService<Env, true>({ LOGIN_FAILURE_LIMIT_PER_IP: 30 }),
		);
		const moduleRef = await Test.createTestingModule({
			providers: [
				UsersService,
				{ provide: USERS_REPOSITORY, useValue: repository },
				{ provide: LoginAttempts, useValue: loginAttempts },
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
				data: { name: "Renamed User", role: undefined },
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
	});

	describe("changeOwnPassword", () => {
		const dto = {
			currentPassword: "Fixture-password-1",
			newPassword: "Fixture-password-2",
		};
		const change = () =>
			service.changeOwnPassword({ actor: self, address: "203.0.113.1", dto });

		test("saves the hash and clears the refresh token in one write", async () => {
			const stored = await hash(dto.currentPassword);
			repository.detail.mockResolvedValue({ ...record, password: stored });

			await change();

			expect(repository.updateIfPassword).toHaveBeenCalledOnce();
			const [saved] = repository.updateIfPassword.mock.calls[0];
			expect(saved).toMatchObject({
				id: record.id,
				password: stored,
				data: { refreshToken: null },
			});
			await expect(verify(saved.data.password!, dto.newPassword)).resolves.toBe(
				true,
			);
		});

		test("is refused when the password changed after it was checked", async () => {
			repository.detail.mockResolvedValue({
				...record,
				password: await hash(dto.currentPassword),
			});
			repository.updateIfPassword.mockResolvedValue(null);

			await expect(change()).rejects.toMatchObject({
				code: "INVALID_CREDENTIALS",
			});
		});

		test("is refused when the account was deleted after the token was checked", async () => {
			repository.detail.mockResolvedValue(null);

			await expect(change()).rejects.toMatchObject({
				code: "INVALID_CREDENTIALS",
			});
			expect(repository.updateIfPassword).not.toHaveBeenCalled();
		});
	});

	describe("changeOwnEmail", () => {
		test("is refused when the password changed after it was checked", async () => {
			repository.detail.mockResolvedValue({
				...record,
				password: await hash("Fixture-password-1"),
			});
			repository.updateIfPassword.mockResolvedValue(null);

			const change = service.changeOwnEmail({
				actor: self,
				address: "203.0.113.1",
				dto: {
					currentPassword: "Fixture-password-1",
					email: "renamed@example.com",
				},
			});

			await expect(change).rejects.toMatchObject({
				code: "INVALID_CREDENTIALS",
			});
		});
	});

	describe("setPassword", () => {
		const dto = { password: "Fixture-password-2" };

		test("saves the hash and clears the refresh token in one write", async () => {
			await service.setPassword({ actor: admin, id: record.id, dto });

			expect(repository.update).toHaveBeenCalledOnce();
			const [{ id, data }] = repository.update.mock.calls[0];
			expect(id).toBe(record.id);
			expect(data.refreshToken).toBeNull();
			await expect(verify(data.password!, dto.password)).resolves.toBe(true);
		});

		test("refuses the admin's own account", async () => {
			const change = service.setPassword({
				actor: admin,
				id: admin.userId,
				dto,
			});

			await expect(change).rejects.toBeInstanceOf(ForbiddenException);
			expect(repository.update).not.toHaveBeenCalled();
		});
	});

	describe("setEmail", () => {
		const dto = { email: "renamed@example.com" };

		test("saves the email and leaves the refresh token alone", async () => {
			await service.setEmail({ actor: admin, id: record.id, dto });

			expect(repository.update).toHaveBeenCalledExactlyOnceWith({
				id: record.id,
				data: { email: dto.email },
			});
		});

		test("refuses the admin's own account", async () => {
			const change = service.setEmail({ actor: admin, id: admin.userId, dto });

			await expect(change).rejects.toBeInstanceOf(ForbiddenException);
			expect(repository.update).not.toHaveBeenCalled();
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
