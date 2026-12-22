import { describe, expect, test } from "vitest";

import { normalizeEmail } from "./normalize-email";

describe("normalizeEmail", () => {
	test.each([
		["user@example.com", "user@example.com"],
		["User.Name@Example.COM", "user.name@example.com"],
		["  user@example.com ", "user@example.com"],
		["\t\n\v\f\ruser@example.com\r\n", "user@example.com"],
		[" \t ", ""],
		["", ""],
	])("turns %j into %j", (email, expected) => {
		expect(normalizeEmail(email)).toBe(expected);
	});

	// Letters and spaces that JavaScript and Postgres don't treat alike.
	test.each([
		["JOSÉ@example.com", "josÉ@example.com"],
		["İ@example.com", "İ@example.com"],
		["ẞ@example.com", "ẞ@example.com"],
		["ΟΔΟΣ@example.com", "ΟΔΟΣ@example.com"],
		["\u212A@example.com", "\u212A@example.com"],
		["\u00A0user@example.com\uFEFF", "\u00A0user@example.com\uFEFF"],
	])("changes only the ASCII characters of %j", (email, expected) => {
		expect(normalizeEmail(email)).toBe(expected);
	});
});
