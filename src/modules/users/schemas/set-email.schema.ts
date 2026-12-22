import type { z } from "zod";

import { createUserSchema } from "./create-user.schema";

export const setEmailSchema = createUserSchema
	.pick({ email: true })
	.meta({ id: "SetEmailDto" });

export type SetEmailDto = z.infer<typeof setEmailSchema>;
