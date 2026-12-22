import { z } from "zod";

import {
	hasNoControlCharacters,
	NO_CONTROL_CHARACTERS,
	textSchema,
} from "@/common/schemas";
import { normalizeEmail } from "@/common/utils";
import { Role } from "@/modules/users/repositories";

/**
 * One `@`, no spaces or quotes, and a dot in the domain, Unicode included
 * (`josé@example.com`, `a!b@example.com`): what `IsEmail` accepted for the
 * existing accounts. Zod's default email pattern is stricter. Spaces around it
 * are let in, for `normalizeEmail` to remove.
 */
const EMAIL =
	/^ *[^\s@"]{1,64}@(?=[^\s@]{1,255} *$)[^\s@.]+(?:\.[^\s@.]+)+ *$/u;

/** The email of an account, wherever one is saved. */
export const emailSchema = z
	.email({ pattern: EMAIL })
	.refine(hasNoControlCharacters, NO_CONTROL_CHARACTERS)
	.overwrite(normalizeEmail)
	.meta({
		description:
			"User email. Saved without spaces around it and with A to Z in lower case.",
	});

export const createUserSchema = z
	.strictObject({
		email: emailSchema,
		name: textSchema.min(1).nullish().meta({ description: "User name" }),
		password: z.string().min(8).meta({ description: "User password" }),
		role: z.enum(Role).optional().meta({
			description: "User role. Only admins can set it.",
			default: Role.USER,
		}),
	})
	.meta({ id: "CreateUserDto" });

export type CreateUserDto = z.infer<typeof createUserSchema>;
