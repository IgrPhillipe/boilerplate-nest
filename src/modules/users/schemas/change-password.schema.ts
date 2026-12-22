import { z } from "zod";

import { createUserSchema } from "./create-user.schema";
import { currentPasswordSchema } from "./current-password.schema";

export const changePasswordSchema = z
	.strictObject({
		currentPassword: currentPasswordSchema,
		newPassword: createUserSchema.shape.password.meta({
			description: "The password to use from now on",
		}),
	})
	.meta({ id: "ChangePasswordDto" });

export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;
