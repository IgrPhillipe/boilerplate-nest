import { z } from "zod";

/**
 * A `Date` in the app, an ISO 8601 string on the wire, for response schemas:
 * the serializer turns the date into the string `JSON.stringify` would send.
 */
export const dateTimeSchema = z.codec(
	z.date(),
	z.string().meta({ format: "date-time" }),
	{
		decode: (date) => date.toISOString(),
		encode: (text) => new Date(text),
	},
);
