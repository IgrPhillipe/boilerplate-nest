import { z } from "zod";

export const healthSchema = z
	.object({ status: z.literal("ok") })
	.meta({ id: "HealthDto" });

export type HealthDto = z.input<typeof healthSchema>;
