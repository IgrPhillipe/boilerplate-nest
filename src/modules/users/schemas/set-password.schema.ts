import type { z } from "zod";

import { createUserSchema } from "./create-user.schema";

export const setPasswordSchema = createUserSchema
	.pick({ password: true })
	.meta({ id: "SetPasswordDto" });

export type SetPasswordDto = z.infer<typeof setPasswordSchema>;
