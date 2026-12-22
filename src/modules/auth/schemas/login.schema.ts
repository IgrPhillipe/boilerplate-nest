import { z } from "zod";

import { textSchema } from "@/common/schemas";

export const loginSchema = z
	.strictObject({
		// Any stored email must be able to log in, whatever rule created it.
		email: textSchema.min(1).meta({
			description:
				"User email. Spaces around it and the case of A to Z are ignored.",
		}),
		password: z.string().min(1).meta({ description: "User password" }),
	})
	.meta({ id: "LoginDto" });

export type LoginDto = z.infer<typeof loginSchema>;
