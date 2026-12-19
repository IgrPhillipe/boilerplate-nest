import { z } from "zod";

import { dateTimeSchema } from "@/common/schemas";
import { Role } from "@/modules/users/repositories";

/**
 * A user as the API sends it. The serializer keeps only these fields, so a
 * password or refresh token a handler returns by mistake never leaves.
 */
export const userSchema = z
	.object({
		id: z.string(),
		email: z.string(),
		name: z.string().nullable(),
		role: z.enum(Role),
		createdAt: dateTimeSchema,
		updatedAt: dateTimeSchema,
	})
	.meta({ id: "UserDto" });

export const userPageSchema = z
	.object({
		data: z.array(userSchema),
		total: z
			.number()
			.int()
			.nonnegative()
			.meta({ description: "Total users matching the search" }),
	})
	.meta({ id: "UserPageDto" });

/** What a handler returns; the serializer turns it into the wire format. */
export type UserDto = z.input<typeof userSchema>;
export type UserPageDto = z.input<typeof userPageSchema>;
