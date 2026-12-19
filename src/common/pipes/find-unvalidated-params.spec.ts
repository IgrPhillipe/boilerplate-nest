import { Body, Param, Query, Req } from "@nestjs/common";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { CurrentUser } from "@/common/decorators";

import { findUnvalidatedParams } from "./find-unvalidated-params";

const schema = z.strictObject({ id: z.string() });

class ValidatedController {
	update(
		@Param({ schema }) params: unknown,
		@Query({ schema }) query: unknown,
		@Body({ schema }) body: unknown,
		@CurrentUser() user: unknown,
		@Req() request: unknown,
	) {
		return [params, query, body, user, request];
	}

	helper() {
		return "not a route";
	}
}

class UnvalidatedController {
	create(@Body() body: unknown) {
		return body;
	}

	list(@Query("search") search: unknown, @Param() params: unknown) {
		return [search, params];
	}
}

class DerivedController extends UnvalidatedController {}

describe("findUnvalidatedParams", () => {
	test("finds nothing when every body, query and param has a schema", () => {
		const found = findUnvalidatedParams([ValidatedController]);

		expect(found).toEqual([]);
	});

	test("lists each body, query and param that has no schema", () => {
		const found = findUnvalidatedParams([UnvalidatedController]);

		expect(found.sort()).toEqual(
			[
				"UnvalidatedController.create: @Body() of argument 0",
				'UnvalidatedController.list: @Query("search") of argument 0',
				"UnvalidatedController.list: @Param() of argument 1",
			].sort(),
		);
	});

	test("finds an argument without a schema when the handler is inherited", () => {
		const found = findUnvalidatedParams([DerivedController]);

		expect(found).toContain("DerivedController.create: @Body() of argument 0");
	});
});
