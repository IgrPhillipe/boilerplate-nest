import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

/** Injects `request.user`, or one of its fields: `@CurrentUser("userId")`. */
export const CurrentUser = createParamDecorator(
	(data: string | undefined, ctx: ExecutionContext): unknown => {
		const user = ctx.switchToHttp().getRequest<Request>().user as
			| Record<string, unknown>
			| undefined;

		return data ? user?.[data] : user;
	},
);
