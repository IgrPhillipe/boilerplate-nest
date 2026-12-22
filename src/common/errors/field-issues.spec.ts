import { describe, expect, test } from "vitest";
import { z } from "zod";

import { toFieldIssueDetails } from "./field-issues";

const detailsOf = (schema: z.ZodType, input: unknown) =>
	toFieldIssueDetails(schema.safeParse(input).error?.issues ?? []);

/** The codes of the value given to `field`, checked against `schema`. */
const issuesOf = (schema: z.ZodType, value: unknown) =>
	detailsOf(z.object({ field: schema }), { field: value }).issues.field;

describe("toFieldIssueDetails", () => {
	test.each([
		{ code: "isString", schema: z.string(), value: 1 },
		{ code: "isString", schema: z.string(), value: undefined },
		{ code: "isNumber", schema: z.number(), value: "1" },
		{ code: "isNumber", schema: z.coerce.number(), value: "one" },
		{ code: "isInt", schema: z.int(), value: 1.5 },
		{ code: "isBoolean", schema: z.boolean(), value: "true" },
		{ code: "isArray", schema: z.array(z.string()), value: "a" },
		{ code: "nestedValidation", schema: z.object({}), value: "a" },
		{ code: "isEmail", schema: z.email(), value: "nope" },
		{ code: "isUuid", schema: z.uuid(), value: "nope" },
		{ code: "isUuid", schema: z.guid(), value: "nope" },
		{ code: "isIso8601", schema: z.iso.date(), value: "2027-02-30" },
		{ code: "isDateTime", schema: z.iso.datetime(), value: "nope" },
		{ code: "isNotEmpty", schema: z.string().min(1), value: "" },
		{ code: "isNotEmpty", schema: z.string().nonempty(), value: "" },
		{ code: "arrayNotEmpty", schema: z.array(z.string()).min(1), value: [] },
	])("gives $code for $value", ({ code, schema, value }) => {
		expect(issuesOf(schema, value)).toEqual([{ code }]);
	});

	test.each([
		{
			code: "min",
			schema: z.number().min(2),
			value: 1,
			params: { min: 2 },
		},
		{
			code: "max",
			schema: z.number().max(2),
			value: 3,
			params: { max: 2 },
		},
		{
			code: "max",
			schema: z.int(),
			value: 1e20,
			params: { max: Number.MAX_SAFE_INTEGER },
		},
		{
			code: "minLength",
			schema: z.string().min(8),
			value: "short",
			params: { min: 8 },
		},
		{
			code: "maxLength",
			schema: z.string().max(3),
			value: "long",
			params: { max: 3 },
		},
		{
			code: "arrayMaxSize",
			schema: z.array(z.string()).max(1),
			value: ["a", "b"],
			params: { max: 1 },
		},
		{
			code: "isIn",
			schema: z.enum(["DAY", "NIGHT"]),
			value: "NOON",
			params: { values: ["DAY", "NIGHT"] },
		},
		{
			code: "isIn",
			schema: z.literal(["a", 2]),
			value: undefined,
			params: { values: ["a", 2] },
		},
	])(
		"gives $code and its params for $value",
		({ code, schema, value, params }) => {
			expect(issuesOf(schema, value)).toEqual([{ code, params }]);
		},
	);

	test("lists the values of a discriminated union when none matches", () => {
		const schema = z.discriminatedUnion("kind", [
			z.object({ kind: z.literal("a") }),
		]);

		const details = detailsOf(schema, { kind: "z" });

		expect(details.issues).toEqual({
			kind: [{ code: "isIn", params: { values: ["a"] } }],
		});
	});

	test("gives each limit its own code when a string breaks both", () => {
		const issues = issuesOf(z.string().nonempty().min(8), "");

		expect(issues).toEqual([
			{ code: "isNotEmpty" },
			{ code: "minLength", params: { min: 8 } },
		]);
	});

	test.each([
		{ rule: "a format with no code", schema: z.url(), value: "nope" },
		{ rule: "a pattern", schema: z.string().regex(/a/), value: "b" },
		{ rule: "an exclusive minimum", schema: z.number().positive(), value: 0 },
		{ rule: "an exclusive maximum", schema: z.number().lt(1), value: 1 },
		{ rule: "a multiple", schema: z.number().multipleOf(2), value: 1 },
		{
			rule: "a minimum of items above one",
			schema: z.array(z.string()).min(2),
			value: ["a"],
		},
		{ rule: "a date limit", schema: z.date().min(new Date()), value: null },
		{
			rule: "an early date",
			schema: z.date().min(new Date("2027-01-01")),
			value: new Date("2026-01-01"),
		},
		{
			rule: "a late date",
			schema: z.date().max(new Date("2026-01-01")),
			value: new Date("2027-01-01"),
		},
		{
			rule: "a union",
			schema: z.union([z.string(), z.number()]),
			value: true,
		},
		{
			rule: "a custom check",
			schema: z.string().refine(() => false),
			value: "",
		},
		{
			rule: "a custom check with an unknown code",
			schema: z
				.string()
				.refine(() => false, { params: { issueCode: "isSomething" } }),
			value: "",
		},
	])("gives invalid for $rule", ({ schema, value }) => {
		expect(issuesOf(schema, value)).toEqual([{ code: "invalid" }]);
	});

	test("takes the code and params a custom check names", () => {
		const unique = z.array(z.string()).refine(() => false, {
			params: { issueCode: "arrayUnique" },
		});
		const short = z.string().refine(() => false, {
			params: { issueCode: "maxLength", issueParams: { max: 3 } },
		});

		expect(issuesOf(unique, [])).toEqual([{ code: "arrayUnique" }]);
		expect(issuesOf(short, "")).toEqual([
			{ code: "maxLength", params: { max: 3 } },
		]);
	});

	test("keys nested fields and fields inside arrays by dotted path", () => {
		const schema = z.object({
			slots: z.array(z.object({ time: z.object({ start: z.int() }) })),
		});

		const details = detailsOf(schema, {
			slots: [{ time: { start: 1 } }, { time: { start: "x" } }],
		});

		expect(Object.keys(details.fields)).toEqual(["slots.1.time.start"]);
		expect(details.issues).toEqual({
			"slots.1.time.start": [{ code: "isNumber" }],
		});
	});

	test("reports invalid elements once, on the array", () => {
		const details = detailsOf(z.object({ tags: z.array(z.string()) }), {
			tags: [1, "a", 2],
		});

		expect(details.fields).toEqual({
			tags: ["Invalid input: expected string, received number"],
		});
		expect(details.issues).toEqual({ tags: [{ code: "isString" }] });
	});

	test("gives each unknown key its own field, at any depth", () => {
		const schema = z.strictObject({
			items: z.array(z.strictObject({})),
		});

		const details = detailsOf(schema, {
			items: [{ extra: 1 }],
			role: "ADMIN",
			constructor: 1,
		});

		expect(details.issues).toEqual({
			"items.0.extra": [{ code: "whitelistValidation" }],
			role: [{ code: "whitelistValidation" }],
			constructor: [{ code: "whitelistValidation" }],
		});
		expect(details.fields.role).toEqual(["Unrecognized key"]);
	});

	test("uses the empty key when the whole input is wrong", () => {
		const details = detailsOf(z.object({}), []);

		expect(details.issues).toEqual({ "": [{ code: "nestedValidation" }] });
	});

	test("reads path segments given as objects, and a missing path", () => {
		const details = toFieldIssueDetails([
			{ message: "a", path: [{ key: "items" }, 0, { key: "name" }] },
			{ message: "b" },
		]);

		expect(details.fields).toEqual({ "items.0.name": ["a"], "": ["b"] });
	});
});
