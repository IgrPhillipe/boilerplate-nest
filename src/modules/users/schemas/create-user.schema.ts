import { Role } from "@modules/users/repositories";
import { z } from "zod";

export const createUserSchema = z
	.strictObject({
		email: z.email().meta({ description: "User email" }),
		name: z.string().min(1).optional().meta({ description: "User name" }),
		password: z.string().min(8).meta({ description: "User password" }),
		role: z.enum(Role).optional().meta({
			description: "User role. Only admins can set it.",
			default: Role.USER,
		}),
	})
	.meta({ id: "CreateUserDto" });

export type CreateUserDto = z.infer<typeof createUserSchema>;
