import { z } from "zod";

import { createUserSchema } from "./create-user.schema";

export const changePasswordSchema = z
	.strictObject({
		// No minimum length: a stored password may be older than the rule for new ones.
		currentPassword: z
			.string()
			.min(1)
			.meta({ description: "The password the account has now" }),
		newPassword: createUserSchema.shape.password.meta({
			description: "The password to use from now on",
		}),
	})
	.meta({ id: "ChangePasswordDto" });

export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;
