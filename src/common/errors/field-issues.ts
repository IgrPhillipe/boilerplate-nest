import type { StandardSchemaValidationPipeOptions } from "@nestjs/common";
import type { z } from "zod";

import { FieldIssueCode, isFieldIssueCode } from "./field-issue-code";

/** A param of a field issue: a limit, a value or a list of allowed values. */
export type FieldIssueParam = string | number | (string | number)[];

export type FieldIssue = {
	code: FieldIssueCode;
	params?: Record<string, FieldIssueParam>;
};

/** `details` of a 400 VALIDATION_ERROR: per field path, messages and their codes. */
export type FieldIssueDetails = {
	fields: Record<string, string[]>;
	issues: Record<string, FieldIssue[]>;
};

/** A Zod issue as the validation pipe hands it over, a Standard Schema issue. */
export type SchemaIssue = Parameters<
	NonNullable<StandardSchemaValidationPipeOptions["exceptionFactory"]>
>[0][number];

type ZodIssue = z.core.$ZodIssue;

type Problem = { path: PropertyKey[]; message: string; issue: FieldIssue };

/** `invalid_type`, by the type the schema expected. */
const CODE_BY_TYPE: Record<string, FieldIssueCode> = {
	string: FieldIssueCode.isString,
	number: FieldIssueCode.isNumber,
	int: FieldIssueCode.isInt,
	boolean: FieldIssueCode.isBoolean,
	array: FieldIssueCode.isArray,
	object: FieldIssueCode.nestedValidation,
};

/** `invalid_format`, by the string format. */
const CODE_BY_FORMAT: Record<string, FieldIssueCode> = {
	email: FieldIssueCode.isEmail,
	uuid: FieldIssueCode.isUuid,
	guid: FieldIssueCode.isUuid,
	date: FieldIssueCode.isIso8601,
	datetime: FieldIssueCode.isDateTime,
};

const INVALID: FieldIssue = { code: FieldIssueCode.invalid };

const codeOnly = (code: FieldIssueCode | undefined): FieldIssue =>
	code ? { code } : INVALID;

const isNumeric = (origin: string) =>
	["number", "int", "bigint"].includes(origin);

const tooSmall = (issue: z.core.$ZodIssueTooSmall): FieldIssue => {
	const min = Number(issue.minimum);
	if (issue.inclusive === false) return INVALID;
	if (isNumeric(issue.origin)) {
		return { code: FieldIssueCode.min, params: { min } };
	}
	// A minimum of one is how a schema says "not empty".
	if (issue.origin === "string") {
		return min === 1
			? { code: FieldIssueCode.isNotEmpty }
			: { code: FieldIssueCode.minLength, params: { min } };
	}
	return issue.origin === "array" && min === 1
		? { code: FieldIssueCode.arrayNotEmpty }
		: INVALID;
};

const tooBig = (issue: z.core.$ZodIssueTooBig): FieldIssue => {
	const max = Number(issue.maximum);
	if (issue.inclusive === false) return INVALID;
	if (isNumeric(issue.origin)) {
		return { code: FieldIssueCode.max, params: { max } };
	}
	if (issue.origin === "string") {
		return { code: FieldIssueCode.maxLength, params: { max } };
	}
	return issue.origin === "array"
		? { code: FieldIssueCode.arrayMaxSize, params: { max } }
		: INVALID;
};

const isIn = (values: readonly unknown[]): FieldIssue => ({
	code: FieldIssueCode.isIn,
	params: {
		values: values.filter(
			(value) => typeof value === "string" || typeof value === "number",
		),
	},
});

/** A custom check names its code in `params.issueCode`. */
const custom = ({ params }: z.core.$ZodIssueCustom): FieldIssue => {
	const code: unknown = params?.issueCode;
	if (!isFieldIssueCode(code)) return INVALID;
	return params?.issueParams
		? { code, params: params.issueParams as FieldIssue["params"] }
		: { code };
};

const toFieldIssue = (issue: ZodIssue): FieldIssue => {
	switch (issue.code) {
		case "invalid_type":
			return codeOnly(CODE_BY_TYPE[issue.expected]);
		case "too_small":
			return tooSmall(issue);
		case "too_big":
			return tooBig(issue);
		case "invalid_format":
			return codeOnly(CODE_BY_FORMAT[issue.format]);
		case "invalid_value":
			return isIn(issue.values);
		// A discriminated union with no matching option lists its values.
		case "invalid_union":
			return "options" in issue && issue.options
				? isIn(issue.options)
				: INVALID;
		case "custom":
			return custom(issue);
		default:
			return INVALID;
	}
};

const pathOf = (issue: SchemaIssue): PropertyKey[] =>
	(issue.path ?? []).map((segment) =>
		typeof segment === "object" ? segment.key : segment,
	);

/** One problem per Zod issue, except unknown keys: one per key. */
const problemsOf = (issue: SchemaIssue): Problem[] => {
	const path = pathOf(issue);
	const zodIssue = issue as unknown as ZodIssue;

	if (zodIssue.code === "unrecognized_keys") {
		return zodIssue.keys.map((key) => ({
			path: [...path, key],
			message: "Unrecognized key",
			issue: { code: FieldIssueCode.whitelistValidation },
		}));
	}

	// An invalid element of an array is reported on the array, as
	// `class-validator` does with `each: true`. A field inside an element
	// keeps its full path.
	return [
		{
			path: typeof path.at(-1) === "number" ? path.slice(0, -1) : path,
			message: issue.message,
			issue: toFieldIssue(zodIssue),
		},
	];
};

/**
 * Turns the issues of a Zod schema into the field errors of the API: messages
 * in `fields` and, in the same order, codes and params in `issues`, both keyed
 * by dotted path (`items.0.name`). A problem with the whole input has the key
 * `""`.
 */
export const toFieldIssueDetails = (
	issues: readonly SchemaIssue[],
): FieldIssueDetails => {
	// A Map, since a client can send a key such as `constructor`.
	const byPath = new Map<string, Map<string, Problem>>();
	for (const problem of issues.flatMap(problemsOf)) {
		const path = problem.path.map(String).join(".");
		const found = byPath.get(path) ?? new Map<string, Problem>();
		// The same problem in several elements of an array is listed once.
		found.set(JSON.stringify([problem.message, problem.issue]), problem);
		byPath.set(path, found);
	}

	const entries = [...byPath].map(
		([path, problems]) => [path, [...problems.values()]] as const,
	);

	return {
		fields: Object.fromEntries(
			entries.map(([path, list]) => [path, list.map((p) => p.message)]),
		),
		issues: Object.fromEntries(
			entries.map(([path, list]) => [path, list.map((p) => p.issue)]),
		),
	};
};
