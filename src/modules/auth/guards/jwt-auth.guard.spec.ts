import { Public } from "@common/decorators";
import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard } from "@nestjs/passport";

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

	it("lets @Public() routes through without checking the token", () => {
		expect(guard.canActivate(contextFor(Routes.prototype.open))).toBe(true);
		expect(passportCanActivate).not.toHaveBeenCalled();
	});

	it("checks the JWT on every other route", () => {
		expect(guard.canActivate(contextFor(Routes.prototype.closed))).toBe(false);
		expect(passportCanActivate).toHaveBeenCalledOnce();
	});
});
