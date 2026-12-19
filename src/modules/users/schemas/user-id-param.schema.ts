import { z } from "zod";

export const userIdParamSchema = z.strictObject({
	id: z.string().min(1).meta({ description: "User ID (cuid)" }),
});

export type UserIdParamDto = z.infer<typeof userIdParamSchema>;
