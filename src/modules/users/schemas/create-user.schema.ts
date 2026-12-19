import { Role } from "@modules/users/repositories";
import { z } from "zod";

/**
 * Any address with one `@`, no spaces and no quotes, Unicode included
 * (`josé@example.com`, `a!b@example.com`). Zod's default email pattern is
 * stricter than the `IsEmail` that saved the existing accounts.
 */
const emailSchema = z.email({ pattern: z.regexes.unicodeEmail });

export const createUserSchema = z
	.strictObject({
		email: emailSchema.meta({ description: "User email" }),
		name: z.string().min(1).nullish().meta({ description: "User name" }),
		password: z.string().min(8).meta({ description: "User password" }),
		role: z.enum(Role).optional().meta({
			description: "User role. Only admins can set it.",
			default: Role.USER,
		}),
	})
	.meta({ id: "CreateUserDto" });

export type CreateUserDto = z.infer<typeof createUserSchema>;
