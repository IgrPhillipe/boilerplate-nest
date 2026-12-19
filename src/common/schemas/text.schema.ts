import { z } from "zod";

const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * For every string a user sends that is stored or searched: a control
 * character (NUL, a line break, a tab) is refused with a 400, where Postgres
 * would fail on a NUL with a 500.
 */
export const hasNoControlCharacters = (value: string) =>
	!CONTROL_CHARACTER.test(value);

export const NO_CONTROL_CHARACTERS = "Control characters are not allowed";

/** A string with no control character. Chain `.min()` or `.max()` as needed. */
export const textSchema = z
	.string()
	.refine(hasNoControlCharacters, NO_CONTROL_CHARACTERS);
