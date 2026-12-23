import type { z } from "zod";

import { createUserSchema } from "./create-user.schema";

/** The password changes on routes of its own. */
export const updateUserSchema = createUserSchema
	.omit({ password: true })
	.partial()
	.meta({ id: "UpdateUserDto" });

export type UpdateUserDto = z.infer<typeof updateUserSchema>;
