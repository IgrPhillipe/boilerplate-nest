import { z } from "zod";

import { textSchema } from "@/common/schemas";

export const userIdParamSchema = z.strictObject({
	id: textSchema.min(1).meta({ description: "User ID (cuid)" }),
});

export type UserIdParamDto = z.infer<typeof userIdParamSchema>;
