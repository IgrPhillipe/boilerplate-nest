/** The one form an email is stored and looked up in. */
export const normalizeEmail = (email: string): string =>
	email.trim().toLowerCase();
