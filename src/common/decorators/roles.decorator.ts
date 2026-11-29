import { SetMetadata } from "@nestjs/common";

export const ROLES_KEY = "roles";
/** Restricts a route to users with one of the given roles (checked by RolesGuard). */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
