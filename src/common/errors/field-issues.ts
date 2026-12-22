import type { StandardSchemaValidationPipeOptions } from "@nestjs/common";
import { z } from "zod";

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

/**
 * A Zod issue as the validation pipe hands it over, a Standard Schema issue.
 * `validateForFieldIssues` adds what a finalized Zod issue no longer says: the
 * schema or check that raised it (`inst`) and whether the value was missing or
 * `null` (`absent`).
 */
export type SchemaIssue = Parameters<
	NonNullable<StandardSchemaValidationPipeOptions["exceptionFactory"]>
>[0][number] & { inst?: unknown; absent?: boolean };

type ZodIssue = z.core.$ZodIssue;

type Problem = {
	path: PropertyKey[];
	message: string;
	issue: FieldIssue;
	/** Whether it is about an element, reported on its array. */
	ofElement?: boolean;
};

/** `invalid_type`, by the type the schema expected. */
const CODE_BY_TYPE: Record<string, FieldIssueCode> = {
	string: FieldIssueCode.isString,
	number: FieldIssueCode.isNumber,
	int: FieldIssueCode.isInt,
	boolean: FieldIssueCode.isBoolean,
	array: FieldIssueCode.isArray,
	object: FieldIssueCode.nestedValidation,
};

/** `invalid_format`, or the format of a schema given the wrong type. */
const CODE_BY_FORMAT: Record<string, FieldIssueCode> = {
	email: FieldIssueCode.isEmail,
	uuid: FieldIssueCode.isUuid,
	guid: FieldIssueCode.isUuid,
	date: FieldIssueCode.isIso8601,
	datetime: FieldIssueCode.isDateTime,
	safeint: FieldIssueCode.isInt,
	int32: FieldIssueCode.isInt,
	uint32: FieldIssueCode.isInt,
};

/** Zod's own wording, for the "not empty" a missing string also fails. */
const NOT_EMPTY_MESSAGE = "Too small: expected string to have >=1 characters";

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

type RuleDef = { format?: string; check?: string; minimum?: number };

/** The definitions of a schema and of its checks. */
const defsOf = (inst: unknown): RuleDef[] => {
	const def = (inst as z.core.$ZodType | undefined)?._zod.def as
		| (RuleDef & { checks?: { _zod: { def: RuleDef } }[] })
		| undefined;
	return def ? [def, ...(def.checks ?? []).map((check) => check._zod.def)] : [];
};

/**
 * A missing value, or one of the wrong type, gets what `class-validator` would
 * give: the code of its format instead of the type's and, when it is missing or
 * `null`, "not empty" too. Limits such as `maxLength` are left out.
 */
const wrongType = (
	{ expected }: z.core.$ZodIssueInvalidType,
	{ inst, absent }: SchemaIssue,
): FieldIssue[] => {
	const defs = defsOf(inst);
	const format = defs
		.map((def) => CODE_BY_FORMAT[def.format ?? ""])
		.find(Boolean);
	const notEmpty =
		absent &&
		expected === "string" &&
		defs.some((def) => def.check === "min_length" && def.minimum === 1);

	return [
		codeOnly(format ?? CODE_BY_TYPE[expected]),
		...(notEmpty ? [{ code: FieldIssueCode.isNotEmpty }] : []),
	];
};

const toFieldIssue = (issue: ZodIssue): FieldIssue => {
	switch (issue.code) {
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

	// An invalid scalar element of an array is reported on the array, as
	// `class-validator` does with `each: true`. An element that should be an
	// object keeps its index, as with `ValidateNested`, and so does a field
	// inside an element.
	const onArray =
		typeof path.at(-1) === "number" &&
		!(zodIssue.code === "invalid_type" && zodIssue.expected === "object");
	const found =
		zodIssue.code === "invalid_type"
			? wrongType(zodIssue, issue)
			: [toFieldIssue(zodIssue)];

	return found.map((fieldIssue) => ({
		path: onArray ? path.slice(0, -1) : path,
		// The issues of a wrong type share one Zod message, except "not empty".
		message:
			zodIssue.code === "invalid_type" &&
			fieldIssue.code === FieldIssueCode.isNotEmpty
				? NOT_EMPTY_MESSAGE
				: issue.message,
		issue: fieldIssue,
		ofElement: onArray,
	}));
};

/**
 * Validates like the schema's Standard Schema `validate`, but each issue also
 * carries its `inst` and `absent`. Zod's public result drops both, so this runs
 * the schema through `zod/v4/core`, without touching Zod's global config.
 */
export const validateForFieldIssues = async <T>(
	schema: z.core.$ZodType<T>,
	value: unknown,
): Promise<{ value: T; issues?: undefined } | { issues: SchemaIssue[] }> => {
	const context = { async: true };
	const result = await schema._zod.run({ value, issues: [] }, context);
	if (!result.issues.length) return { value: result.value as T };

	return {
		issues: result.issues.map((raw) => ({
			...z.core.util.finalizeIssue(raw, context, z.config()),
			inst: raw.inst,
			absent: raw.input === undefined || raw.input === null,
		})),
	};
};

/**
 * Turns the issues of a Zod schema into the field errors of the API: messages
 * in `fields` and, in the same order, codes and params in `issues`, both keyed
 * by dotted path (`items.0.name`). A problem with the whole input has the key
 * `""`. The issues come from `validateForFieldIssues`; without what it
 * adds, a wrong type gets the code of the type alone.
 */
export const toFieldIssueDetails = (
	issues: readonly SchemaIssue[],
): FieldIssueDetails => {
	// A Map, since a client can send a key such as `constructor`.
	const byPath = new Map<string, Map<string, Problem>>();
	for (const problem of issues.flatMap(problemsOf)) {
		const path = problem.path.map(String).join(".");
		const found = byPath.get(path) ?? new Map<string, Problem>();
		// Elements of an array that fail the same rule are listed once, even if
		// their messages differ, as `class-validator` does.
		const { message, issue, ofElement } = problem;
		const key = JSON.stringify(ofElement ? [issue] : [message, issue]);
		if (!found.has(key)) found.set(key, problem);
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
