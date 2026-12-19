import { z } from "zod";

export const tokenResponseSchema = z
	.object({
		accessToken: z.string(),
		refreshToken: z.string(),
	})
	.meta({ id: "TokenResponseDto" });

export type TokenResponseDto = z.input<typeof tokenResponseSchema>;
