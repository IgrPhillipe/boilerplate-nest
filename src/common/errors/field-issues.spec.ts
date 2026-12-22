import { describe, expect, test } from "vitest";
import { z } from "zod";

import { toFieldIssueDetails, validateForFieldIssues } from "./field-issues";

const detailsOf = async (schema: z.ZodType, input: unknown) =>
	toFieldIssueDetails(
		(await validateForFieldIssues(schema, input)).issues ?? [],
	);

/** The codes of the value given to `field`, checked against `schema`. */
const issuesOf = async (schema: z.ZodType, value: unknown) =>
	(await detailsOf(z.object({ field: schema }), { field: value })).issues.field;

/** The codes alone, in any order. */
const codesOf = async (schema: z.ZodType, value: unknown) =>
	(await issuesOf(schema, value))?.map((issue) => issue.code).sort();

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
	])("gives $code for $value", async ({ code, schema, value }) => {
		expect(await issuesOf(schema, value)).toEqual([{ code }]);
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
		async ({ code, schema, value, params }) => {
			expect(await issuesOf(schema, value)).toEqual([{ code, params }]);
		},
	);

	test("lists the values of a discriminated union when none matches", async () => {
		const schema = z.discriminatedUnion("kind", [
			z.object({ kind: z.literal("a") }),
		]);

		const details = await detailsOf(schema, { kind: "z" });

		expect(details.issues).toEqual({
			kind: [{ code: "isIn", params: { values: ["a"] } }],
		});
	});

	test("gives each limit its own code when a string breaks both", async () => {
		const issues = await issuesOf(z.string().nonempty().min(8), "");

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
	])("gives invalid for $rule", async ({ schema, value }) => {
		expect(await issuesOf(schema, value)).toEqual([{ code: "invalid" }]);
	});

	test("takes the code and params a custom check names", async () => {
		const unique = z.array(z.string()).refine(() => false, {
			params: { issueCode: "arrayUnique" },
		});
		const short = z.string().refine(() => false, {
			params: { issueCode: "maxLength", issueParams: { max: 3 } },
		});

		expect(await issuesOf(unique, [])).toEqual([{ code: "arrayUnique" }]);
		expect(await issuesOf(short, "")).toEqual([
			{ code: "maxLength", params: { max: 3 } },
		]);
	});

	test("keys nested fields and fields inside arrays by dotted path", async () => {
		const schema = z.object({
			slots: z.array(z.object({ time: z.object({ start: z.int() }) })),
		});

		const details = await detailsOf(schema, {
			slots: [{ time: { start: 1 } }, { time: { start: "x" } }],
		});

		expect(Object.keys(details.fields)).toEqual(["slots.1.time.start"]);
		expect(details.issues).toEqual({
			"slots.1.time.start": [{ code: "isInt" }],
		});
	});

	test.each([
		{ name: "email", schema: z.email(), code: "isEmail" },
		{ name: "string().email()", schema: z.string().email(), code: "isEmail" },
		{ name: "uuid", schema: z.uuid(), code: "isUuid" },
		{ name: "uuidv7", schema: z.uuidv7(), code: "isUuid" },
		{ name: "iso.date", schema: z.iso.date(), code: "isIso8601" },
		{ name: "iso.datetime", schema: z.iso.datetime(), code: "isDateTime" },
		{ name: "int", schema: z.int(), code: "isInt" },
		{ name: "int32", schema: z.int32(), code: "isInt" },
		{ name: "number().int()", schema: z.number().int(), code: "isInt" },
	])(
		"gives $code to a $name that is missing or of the wrong type",
		async ({ schema, code }) => {
			const bounded = z.object({ field: schema });

			for (const input of [{}, { field: null }, { field: true }]) {
				expect((await detailsOf(bounded, input)).issues).toEqual({
					field: [{ code }],
				});
			}
		},
	);

	test.each([
		{ value: "3", schema: z.int().min(1).max(5) },
		{ value: "abc", schema: z.number().int().min(1) },
		{ value: "abc", schema: z.coerce.number().int().min(1) },
		{ value: undefined, schema: z.coerce.number().int().min(1) },
	])("gives isInt alone to $value", async ({ schema, value }) => {
		expect(await issuesOf(schema, value)).toEqual([{ code: "isInt" }]);
	});

	test.each([
		{ name: "plain", schema: z.string().min(1).max(3) },
		{ name: "trimmed", schema: z.string().trim().min(1) },
		{ name: "nonempty", schema: z.string().nonempty() },
		{ name: "optional", schema: z.string().min(1).optional(), value: null },
		{ name: "nullable", schema: z.string().min(1).nullable() },
		{ name: "defaulted", schema: z.string().min(1).default("a"), value: null },
	])(
		"gives isString and isNotEmpty to a missing $name string",
		async ({ schema, value }) => {
			expect(await codesOf(schema, value)).toEqual(["isNotEmpty", "isString"]);
		},
	);

	test("gives each code of a missing non-empty string its own message", async () => {
		const details = await detailsOf(z.object({ name: z.string().min(1) }), {});

		expect(details.fields.name).toEqual([
			"Invalid input: expected string, received undefined",
			"Too small: expected string to have >=1 characters",
		]);
	});

	test("gives a non-empty string of the wrong type only isString", async () => {
		expect(await codesOf(z.string().min(1), 1)).toEqual(["isString"]);
	});

	test.each([
		{ schema: z.email().min(1), codes: ["isEmail", "isNotEmpty"] },
		{ schema: z.string().min(8), codes: ["isString"] },
		{ schema: z.number().min(1), codes: ["isNumber"] },
		{ schema: z.boolean(), codes: ["isBoolean"] },
	])("gives $codes to a missing value", async ({ schema, codes }) => {
		expect(await codesOf(schema, undefined)).toEqual(codes);
	});

	test("keeps the format of a field in nested objects and arrays", async () => {
		const schema = z.strictObject({
			owner: z.strictObject({ email: z.email() }),
			ids: z.array(z.uuid()),
		});

		const details = await detailsOf(schema, { owner: {}, ids: [1] });

		expect(details.issues).toEqual({
			"owner.email": [{ code: "isEmail" }],
			ids: [{ code: "isUuid" }],
		});
	});

	test.each([
		{ value: ["x"], paths: ["f.0"] },
		{ value: [null], paths: ["f.0"] },
		{ value: [{ start: 1 }, 3, "y"], paths: ["f.1", "f.2"] },
		{ value: [[]], paths: ["f.0"] },
	])(
		"reports each element of $value that is not an object by its index",
		async ({ value, paths }) => {
			const schema = z.object({
				f: z.array(z.object({ start: z.int() })),
			});

			const details = await detailsOf(schema, { f: value });

			expect(details.issues).toEqual(
				Object.fromEntries(
					paths.map((path) => [path, [{ code: "nestedValidation" }]]),
				),
			);
		},
	);

	test("reports invalid elements once, on the array", async () => {
		const details = await detailsOf(z.object({ tags: z.array(z.string()) }), {
			tags: [1, "a", 2],
		});

		expect(details.fields).toEqual({
			tags: ["Invalid input: expected string, received number"],
		});
		expect(details.issues).toEqual({ tags: [{ code: "isString" }] });
	});

	test("lists a code once when elements fail it with different messages", async () => {
		const details = await detailsOf(z.object({ ids: z.array(z.uuid()) }), {
			ids: [1, "a"],
		});

		expect(details.fields.ids).toHaveLength(1);
		expect(details.issues).toEqual({ ids: [{ code: "isUuid" }] });
	});

	test("gives each unknown key its own field, at any depth", async () => {
		const schema = z.strictObject({
			items: z.array(z.strictObject({})),
		});

		const details = await detailsOf(schema, {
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

	test("uses the empty key when the whole input is wrong", async () => {
		const details = await detailsOf(z.object({}), []);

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
