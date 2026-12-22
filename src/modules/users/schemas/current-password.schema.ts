import { z } from "zod";

/** No minimum length: a stored password may be older than the rule for new ones. */
export const currentPasswordSchema = z
	.string()
	.min(1)
	.meta({ description: "The password the account has now" });
