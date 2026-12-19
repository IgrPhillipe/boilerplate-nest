import {
	type CanActivate,
	type ExecutionContext,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";

import { ROLES_KEY } from "@/common/decorators";
import type { AuthenticatedUser } from "@/modules/auth/types";

/** Registered globally after JwtAuthGuard; enforces `@Roles(...)`. */
@Injectable()
export class RolesGuard implements CanActivate {
	constructor(private readonly reflector: Reflector) {}

	canActivate(context: ExecutionContext): boolean {
		const roles = this.reflector.getAllAndOverride<string[] | undefined>(
			ROLES_KEY,
			[context.getHandler(), context.getClass()],
		);
		if (!roles?.length) return true;

		const user = context.switchToHttp().getRequest<Request>().user as
			| AuthenticatedUser
			| undefined;
		if (user && roles.includes(user.role)) return true;

		throw new ForbiddenException("Insufficient role");
	}
}
