const OUTER_SPACE = " \t\n\v\f\r";

/**
 * The one form an email is stored and looked up in: no ASCII space around it,
 * and the letters A to Z in lower case. Any other character stays as it is,
 * because `toLowerCase()` and `trim()` disagree with Postgres on some of them.
 *
 * The `User_email_normalized_check` constraint has the same rule in SQL, and
 * refuses any other form: change both together, in a new migration.
 */
export const normalizeEmail = (email: string): string => {
	let start = 0;
	let end = email.length;
	// Not a regular expression: `/\s+$/` takes quadratic time on a long input.
	while (start < end && OUTER_SPACE.includes(email[start])) start++;
	while (end > start && OUTER_SPACE.includes(email[end - 1])) end--;

	return email
		.slice(start, end)
		.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
};
