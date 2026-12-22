import { UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import * as argon2 from "@node-rs/argon2";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { UsersService } from "@/modules/users/users.service";
import { buildUserRecord } from "@/tests/fixtures/users";

import { AuthService } from "./auth.service";

vi.mock("@node-rs/argon2", { spy: true });

const record = buildUserRecord();
const config: Record<string, string> = {
	JWT_ACCESS_SECRET: "a".repeat(32),
	JWT_REFRESH_SECRET: "b".repeat(32),
	JWT_ACCESS_EXPIRES_IN: "15m",
	JWT_REFRESH_EXPIRES_IN: "7d",
};

describe("AuthService", () => {
	let service: AuthService;
	const usersService = {
		findByEmail: vi.fn(),
		findByIdForAuth: vi.fn(),
		updateRefreshTokenIfPassword: vi.fn(),
	};

	beforeEach(async () => {
		vi.clearAllMocks();
		usersService.updateRefreshTokenIfPassword.mockResolvedValue(record);
		const moduleRef = await Test.createTestingModule({
			providers: [
				AuthService,
				JwtService,
				{ provide: UsersService, useValue: usersService },
				{
					provide: ConfigService,
					useValue: { get: (key: string) => config[key] },
				},
			],
		}).compile();

		service = moduleRef.get(AuthService);
	});

	test("verifies a hash when the email is unknown, so timing doesn't reveal it", async () => {
		usersService.findByEmail.mockResolvedValue(null);

		const user = await service.validateUser({
			email: "nobody@example.com",
			password: "whatever",
		});

		expect(user).toBeNull();
		expect(argon2.verify).toHaveBeenCalledOnce();
	});

	test("issues distinct token pairs when two logins happen in the same second", async () => {
		const first = await service.login(record);
		const second = await service.login(record);

		expect(second.accessToken).not.toBe(first.accessToken);
		expect(second.refreshToken).not.toBe(first.refreshToken);
	});

	test("refuses a login when the stored password is no longer the one it checked", async () => {
		usersService.updateRefreshTokenIfPassword.mockResolvedValue(null);

		const login = service.login(record);

		await expect(login).rejects.toBeInstanceOf(UnauthorizedException);
		expect(usersService.updateRefreshTokenIfPassword).toHaveBeenCalledWith({
			id: record.id,
			password: record.password,
			refreshToken: expect.stringMatching(/^\$argon2/) as string,
		});
	});

	test("refuses a refresh when the stored password is no longer the one it read", async () => {
		usersService.findByIdForAuth.mockResolvedValue({
			...record,
			refreshToken: await argon2.hash("raw-refresh-token"),
		});
		usersService.updateRefreshTokenIfPassword.mockResolvedValue(null);

		const refresh = service.refreshTokens({
			userId: record.id,
			refreshToken: "raw-refresh-token",
		});

		await expect(refresh).rejects.toBeInstanceOf(UnauthorizedException);
	});
});
