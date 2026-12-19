import { z } from "zod";

export const loginSchema = z
	.strictObject({
		email: z.email().meta({ description: "User email" }),
		password: z.string().min(1).meta({ description: "User password" }),
	})
	.meta({ id: "LoginDto" });

export type LoginDto = z.infer<typeof loginSchema>;
