import {
	USERS_REPOSITORY,
	type UserRecord,
	type UsersRepository,
} from "@modules/users/repositories";
import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { verify } from "@node-rs/argon2";
import type { Mock } from "vitest";

import { UsersService } from "./users.service";

const record: UserRecord = {
	id: "user-1",
	email: "ada@example.com",
	name: "Ada",
	password: "hashed",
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

	describe("delete", () => {
		it("does not delete a user that does not exist", async () => {
			repository.detail.mockResolvedValue(null);

			await expect(service.delete("missing")).rejects.toBeInstanceOf(
				NotFoundException,
			);
			expect(repository.delete).not.toHaveBeenCalled();
		});
	});
});
