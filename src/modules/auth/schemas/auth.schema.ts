import { z } from "zod";

export const loginSchema = z.object({
	email: z.string().email(),
	password: z.string().min(1),
});

export const tokenResponseSchema = z.object({
	accessToken: z.string(),
	refreshToken: z.string(),
});

export type LoginDto = z.infer<typeof loginSchema>;
export type TokenResponse = z.infer<typeof tokenResponseSchema>;
