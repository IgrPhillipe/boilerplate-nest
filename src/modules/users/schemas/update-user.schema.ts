import type { z } from "zod";

import { createUserSchema } from "./create-user.schema";

export const updateUserSchema = createUserSchema
	.partial()
	.meta({ id: "UpdateUserDto" });

export type UpdateUserDto = z.infer<typeof updateUserSchema>;
