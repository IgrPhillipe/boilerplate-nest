import { z } from "zod";

import { textSchema } from "@/common/schemas";

export const MAX_PAGE_SIZE = 100;

/** Query values arrive as strings, so the numbers are coerced. */
export const listUsersQuerySchema = z.strictObject({
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(10),
	search: textSchema.optional(),
});

export type ListUsersQueryDto = z.infer<typeof listUsersQuerySchema>;
