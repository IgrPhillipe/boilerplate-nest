import {
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Post,
	SerializeOptions,
} from "@nestjs/common";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { findUnserializedHandlers } from "./find-unserialized-handlers";

const schema = z.object({ id: z.string() });

@Controller("serialized")
class SerializedController {
	@Get()
	@SerializeOptions({ schema })
	read() {
		return { id: "1" };
	}

	@Delete()
	@HttpCode(HttpStatus.NO_CONTENT)
	remove() {
		return undefined;
	}

	helper() {
		return "not a route";
	}
}

@Controller("classwide")
@SerializeOptions({ schema })
class ClasswideController {
	@Get()
	read() {
		return { id: "1" };
	}
}

@Controller("unserialized")
class UnserializedController {
	@Get()
	read() {
		return { id: "1" };
	}

	@Post()
	@HttpCode(HttpStatus.OK)
	@SerializeOptions({})
	create() {
		return { id: "1" };
	}
}

class DerivedController extends UnserializedController {}

describe("findUnserializedHandlers", () => {
	test("finds nothing when every route has a schema or answers 204", () => {
		const found = findUnserializedHandlers([
			SerializedController,
			ClasswideController,
		]);

		expect(found).toEqual([]);
	});

	test("lists each route that sends a body without a schema", () => {
		const found = findUnserializedHandlers([UnserializedController]);

		expect(found.sort()).toEqual([
			"UnserializedController.create",
			"UnserializedController.read",
		]);
	});

	test("finds a route without a schema when the handler is inherited", () => {
		const found = findUnserializedHandlers([DerivedController]);

		expect(found).toContain("DerivedController.read");
	});
});
