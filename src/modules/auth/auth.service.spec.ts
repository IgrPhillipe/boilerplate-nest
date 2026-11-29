import { UsersService } from "@modules/users/users.service";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import * as argon2 from "@node-rs/argon2";

import { AuthService } from "./auth.service";

vi.mock("@node-rs/argon2", { spy: true });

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
		updateRefreshToken: vi.fn(),
	};

	beforeEach(async () => {
		vi.clearAllMocks();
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

	it("runs argon2 for an unknown email too, so timing does not reveal it", async () => {
		usersService.findByEmail.mockResolvedValue(null);

		await expect(
			service.validateUser("nobody@example.com", "whatever"),
		).resolves.toBeNull();
		expect(argon2.verify).toHaveBeenCalledOnce();
	});

	it("issues distinct token pairs within the same second", async () => {
		vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
		const user = { id: "user-1", email: "ada@example.com" };

		const first = await service.login(user);
		const second = await service.login(user);
		vi.useRealTimers();

		expect(second.accessToken).not.toBe(first.accessToken);
		expect(second.refreshToken).not.toBe(first.refreshToken);
	});
});
