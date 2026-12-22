/**
 * Every `code` of a field issue (`details.issues` of a 400 VALIDATION_ERROR),
 * so a client can word each one in its own language. The names are those of
 * the `class-validator` decorators, which clients may already know. Each
 * comment names the params the issue carries. A custom Zod check names its
 * code with `params: { issueCode, issueParams }`; add a new code here and
 * regenerate `openapi.json`. A code outside this list goes out as `invalid`.
 */
export const FieldIssueCode = {
	/** A problem that names no rule of its own. */
	invalid: "invalid",
	isNotEmpty: "isNotEmpty",
	isString: "isString",
	isBoolean: "isBoolean",
	isInt: "isInt",
	isNumber: "isNumber",
	/** `{ min }` */
	min: "min",
	/** `{ max }` */
	max: "max",
	/** `{ min }` */
	minLength: "minLength",
	/** `{ max }` */
	maxLength: "maxLength",
	isEmail: "isEmail",
	isUuid: "isUuid",
	/** `{ values }` */
	isIn: "isIn",
	isArray: "isArray",
	arrayNotEmpty: "arrayNotEmpty",
	/** `{ max }` */
	arrayMaxSize: "arrayMaxSize",
	arrayUnique: "arrayUnique",
	/** A calendar date, such as 2027-02-01. */
	isIso8601: "isIso8601",
	/** A date and time with its offset, such as 2027-01-10T09:00:00-03:00. */
	isDateTime: "isDateTime",
	/** A nested object or list of objects that isn't one. */
	nestedValidation: "nestedValidation",
	/** A field the request may not send. */
	whitelistValidation: "whitelistValidation",
} as const;

export type FieldIssueCode =
	(typeof FieldIssueCode)[keyof typeof FieldIssueCode];

const CODES = new Set<string>(Object.values(FieldIssueCode));

export const isFieldIssueCode = (code: unknown): code is FieldIssueCode =>
	typeof code === "string" && CODES.has(code);
