import { z } from "zod";

import { emailSchema } from "./create-user.schema";
import { currentPasswordSchema } from "./current-password.schema";

export const changeEmailSchema = z
	.strictObject({
		currentPassword: currentPasswordSchema,
		email: emailSchema,
	})
	.meta({ id: "ChangeEmailDto" });

export type ChangeEmailDto = z.infer<typeof changeEmailSchema>;
