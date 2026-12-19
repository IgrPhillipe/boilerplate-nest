import type { Role } from "@/modules/users/repositories";

/** What the JWT access strategy puts on `request.user`. */
export type AuthenticatedUser = {
	userId: string;
	email: string;
	role: Role;
};
