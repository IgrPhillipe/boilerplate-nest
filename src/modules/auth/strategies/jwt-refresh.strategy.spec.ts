import type { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import { describe, expect, test } from "vitest";

import { JwtRefreshStrategy } from "./jwt-refresh.strategy";

const PAYLOAD = { sub: "user-1", email: "user@example.com", jti: "token-1" };

const buildStrategy = () =>
	new JwtRefreshStrategy({
		get: () => "b".repeat(32),
	} as unknown as ConfigService<never, true>);

const requestWith = (headers: Record<string, string>) =>
	({ headers }) as unknown as Request;

describe("JwtRefreshStrategy", () => {
	test("returns the raw token from the header when the payload is valid", () => {
		const request = requestWith({ authorization: "Bearer raw-refresh-token" });

		const user = buildStrategy().validate(request, PAYLOAD);

		expect(user).toEqual({
			userId: "user-1",
			email: "user@example.com",
			refreshToken: "raw-refresh-token",
		});
	});

	test("returns an empty token when the request has no bearer header", () => {
		const user = buildStrategy().validate(requestWith({}), PAYLOAD);

		expect(user.refreshToken).toBe("");
	});
});
