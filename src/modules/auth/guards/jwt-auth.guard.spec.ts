import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard } from "@nestjs/passport";
import { afterEach, describe, expect, test, vi } from "vitest";

import { Public } from "@/common/decorators";

import { JwtAuthGuard } from "./jwt-auth.guard";

class Routes {
	@Public()
	open(this: void) {
		return "open";
	}

	closed(this: void) {
		return "closed";
	}
}

const contextFor = (handler: () => string) =>
	({
		getHandler: () => handler,
		getClass: () => Routes,
	}) as unknown as ExecutionContext;

describe("JwtAuthGuard", () => {
	const guard = new JwtAuthGuard(new Reflector());
	const passportCanActivate = vi
		.spyOn(AuthGuard("jwt").prototype, "canActivate")
		.mockReturnValue(false);

	afterEach(() => passportCanActivate.mockClear());

	test("skips the token check when the route is @Public()", () => {
		const allowed = guard.canActivate(contextFor(Routes.prototype.open));

		expect(allowed).toBe(true);
		expect(passportCanActivate).not.toHaveBeenCalled();
	});

	test("checks the token when the route isn't @Public()", () => {
		const allowed = guard.canActivate(contextFor(Routes.prototype.closed));

		expect(allowed).toBe(false);
		expect(passportCanActivate).toHaveBeenCalledOnce();
	});
});
