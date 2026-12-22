import { ApiTooManyRequestsResponse } from "@nestjs/swagger";

/** Documents the 429 of `LoginAttempts`, on every route that checks a password. */
export const ApiTooManyAttempts = () =>
	ApiTooManyRequestsResponse({
		description: "Too many wrong passwords, for this email or this address",
		headers: {
			"Retry-After": {
				description: "Seconds to wait before another attempt",
				schema: { type: "integer" },
			},
		},
	});
