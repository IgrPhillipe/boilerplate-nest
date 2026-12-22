import type { z } from "zod";

import { createUserSchema } from "./create-user.schema";

/** The email and the password change on routes of their own, which check more. */
export const updateUserSchema = createUserSchema
	.omit({ email: true, password: true })
	.partial()
	.meta({ id: "UpdateUserDto" });

export type UpdateUserDto = z.infer<typeof updateUserSchema>;
