import type { AuthenticatedUser } from "@modules/auth/types";
import {
	USERS_REPOSITORY,
	type UserRecord,
	type UsersRepository,
} from "@modules/users/repositories";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { verify } from "@node-rs/argon2";
import type { Mock } from "vitest";

import { UsersService } from "./users.service";

const admin: AuthenticatedUser = {
	userId: "admin-1",
	email: "admin@example.com",
	role: "ADMIN",
};
const self: AuthenticatedUser = {
	userId: "user-1",
	email: "ada@example.com",
	role: "USER",
};
const other: AuthenticatedUser = {
	userId: "user-2",
	email: "bob@example.com",
	role: "USER",
};

const record: UserRecord = {
	id: "user-1",
	email: "ada@example.com",
	name: "Ada",
	password: "hashed",
	role: "USER",
	refreshToken: "refresh-token",
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
	updatedAt: new Date("2026-01-02T00:00:00.000Z"),
	deletedAt: null,
};

describe("UsersService", () => {
	let service: UsersService;
	let repository: { [K in keyof UsersRepository]: Mock<UsersRepository[K]> };

	beforeEach(async () => {
		repository = {
			create: vi.fn(),
			list: vi.fn(),
			detail: vi.fn(),
			byEmail: vi.fn(),
			updateRefreshToken: vi.fn(),
			update: vi.fn(),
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
		it("returns the user without sensitive fields", async () => {
			repository.detail.mockResolvedValue(record);

			await expect(service.findOne(record.id)).resolves.toEqual({
				id: record.id,
				email: record.email,
				name: record.name,
				role: record.role,
				createdAt: record.createdAt,
				updatedAt: record.updatedAt,
			});
			expect(repository.detail).toHaveBeenCalledWith(record.id);
		});

		it("throws NotFoundException when the user does not exist", async () => {
			repository.detail.mockResolvedValue(null);

			await expect(service.findOne("missing")).rejects.toBeInstanceOf(
				NotFoundException,
			);
		});
	});

	describe("create", () => {
		it("stores a hash of the password, not the password itself", async () => {
			repository.create.mockResolvedValue(record);

			await service.create({
				email: record.email,
				name: "Ada",
				password: "S3cret!pass",
			});

			const [data] = repository.create.mock.calls[0];
			expect(data.email).toBe(record.email);
			expect(data.password).not.toBe("S3cret!pass");
			await expect(verify(data.password, "S3cret!pass")).resolves.toBe(true);
		});
	});

	describe("findAll", () => {
		it("passes an empty search as undefined", async () => {
			repository.list.mockResolvedValue({ data: [], total: 0 });

			await service.findAll(2, 10, "");

			expect(repository.list).toHaveBeenCalledWith({
				page: 2,
				limit: 10,
				search: undefined,
			});
		});
	});

	describe("update", () => {
		beforeEach(() => {
			repository.detail.mockResolvedValue(record);
			repository.update.mockResolvedValue(record);
		});

		it("lets users update themselves", async () => {
			await service.update(self, record.id, { name: "Ada L." });

			expect(repository.update).toHaveBeenCalledWith({
				id: record.id,
				data: { email: undefined, name: "Ada L.", role: undefined },
			});
		});

		it("lets admins update anyone", async () => {
			await service.update(admin, record.id, { role: "ADMIN" });

			expect(repository.update).toHaveBeenCalledOnce();
		});

		it("forbids users from updating someone else", async () => {
			await expect(
				service.update(other, record.id, { password: "N3w!password" }),
			).rejects.toBeInstanceOf(ForbiddenException);
			expect(repository.update).not.toHaveBeenCalled();
		});

		it("forbids users from changing their own role", async () => {
			await expect(
				service.update(self, record.id, { role: "ADMIN" }),
			).rejects.toBeInstanceOf(ForbiddenException);
			expect(repository.update).not.toHaveBeenCalled();
		});

		it("hashes a new password and clears the refresh token", async () => {
			await service.update(self, record.id, { password: "N3w!password" });

			const [{ data }] = repository.update.mock.calls[0];
			expect(data.refreshToken).toBeNull();
			await expect(verify(data.password!, "N3w!password")).resolves.toBe(true);
		});
	});

	describe("delete", () => {
		it("does not delete a user that does not exist", async () => {
			repository.detail.mockResolvedValue(null);

			await expect(service.delete(admin, "missing")).rejects.toBeInstanceOf(
				NotFoundException,
			);
			expect(repository.delete).not.toHaveBeenCalled();
		});

		it("forbids users from deleting someone else", async () => {
			repository.detail.mockResolvedValue(record);

			await expect(service.delete(other, record.id)).rejects.toBeInstanceOf(
				ForbiddenException,
			);
			expect(repository.delete).not.toHaveBeenCalled();
		});

		it("lets users delete themselves", async () => {
			repository.detail.mockResolvedValue(record);

			await service.delete(self, record.id);

			expect(repository.delete).toHaveBeenCalledWith(record.id);
		});
	});
});
